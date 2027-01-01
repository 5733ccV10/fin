package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"time"

	"fin/server/internal/api"
	"fin/server/internal/config"
	"fin/server/internal/console"
	"fin/server/internal/database"
	"fin/server/internal/service"
)

const usage = `Usage:
  go run . --stage|--prod                  start the API
  go run . --stage|--prod backup           save a backup in backups/
  go run . --stage|--prod restore FILE     replace all data with a backup
`

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
		os.Exit(1)
	}
}

func run() error {
	flag.Usage = func() { fmt.Fprint(os.Stderr, usage) }
	stage := flag.Bool("stage", false, "use the stage database")
	prod := flag.Bool("prod", false, "use the prod database")
	flag.Parse()

	if *stage == *prod {
		flag.Usage()
		return errors.New("pass exactly one of --stage or --prod")
	}
	name := config.Stage
	if *prod {
		name = config.Prod
	}

	command, rest := "serve", flag.Args()
	if len(rest) > 0 {
		command, rest = rest[0], rest[1:]
	}

	switch {
	case command == "serve" && len(rest) == 0:
		return serve(name)
	case command == "backup" && len(rest) == 0:
		return backup(name)
	case command == "restore" && len(rest) == 1:
		return restore(name, rest[0])
	default:
		flag.Usage()
		return errors.New("unknown command")
	}
}

func serve(name string) error {
	env, err := config.Load(name)
	if err != nil {
		return err
	}

	listener, err := net.Listen("tcp", api.Address)
	if err != nil {
		return fmt.Errorf("can't listen on %s; is the server already running? %w", api.Address, err)
	}
	defer listener.Close()

	db, err := database.Open(env)
	if err != nil {
		return err
	}
	if err := database.Migrate(env); err != nil {
		return err
	}

	app := service.New(db)
	if err := app.PostDue(); err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	go everyHour(ctx, func() {
		if err := app.PostDue(); err != nil {
			log.Printf("Couldn't add the salary, bills and SIP instalments that are due: %v", err)
		}
	})
	go func() {
		app.RefreshPrices(ctx)
		everyHour(ctx, func() { app.RefreshPrices(ctx) })
	}()

	server := &http.Server{
		Handler:           api.NewRouter(app, env.Name),
		ReadHeaderTimeout: 5 * time.Second,
	}
	failed := make(chan error, 1)
	go func() { failed <- server.Serve(listener) }()
	log.Printf("Using %s. API ready on http://%s/api", env.Database, api.Address)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
		log.Print("Stopping")
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}

func everyHour(ctx context.Context, run func()) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			run()
		}
	}
}

func backup(name string) error {
	env, err := config.Load(name)
	if err != nil {
		return err
	}
	path, err := database.Backup(env)
	if err != nil {
		return err
	}
	fmt.Println("Saved", path)
	return nil
}

func restore(name, path string) error {
	if err := database.CheckDump(path); err != nil {
		return err
	}
	env, err := config.Load(name)
	if err != nil {
		return err
	}

	prompt := fmt.Sprintf("This replaces everything in %s with %s.\nType %s to continue: ", env.Database, path, env.Name)
	answer, err := console.ReadLine(prompt)
	if err != nil {
		return err
	}
	if answer != env.Name {
		return errors.New("cancelled; nothing was changed")
	}

	saved, err := database.Backup(env)
	if err != nil {
		return fmt.Errorf("nothing was restored because the safety backup failed: %w", err)
	}
	fmt.Println("Saved the current data to", saved)

	if err := database.Restore(env, path); err != nil {
		return fmt.Errorf("the restore failed and was rolled back: %w", err)
	}
	fmt.Println("Restored", env.Database)
	return nil
}
