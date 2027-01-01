package database

import (
	"errors"
	"fmt"
	"io/fs"
	"log"

	"github.com/golang-migrate/migrate/v4"
	migratepgx "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/jackc/pgx/v5/stdlib"

	"fin/server/internal/config"
	"fin/server/migrations"
)

func Migrate(env config.Environment) error {
	files, err := iofs.New(migrations.Files, ".")
	if err != nil {
		return err
	}
	latest, err := latestVersion(files)
	if err != nil {
		return err
	}

	settings, err := connectionConfig(env)
	if err != nil {
		return err
	}
	pool := stdlib.OpenDB(*settings)
	driver, err := migratepgx.WithInstance(pool, &migratepgx.Config{})
	if err != nil {
		pool.Close()
		return err
	}
	migrator, err := migrate.NewWithInstance("iofs", files, "pgx5", driver)
	if err != nil {
		driver.Close()
		return err
	}
	defer migrator.Close()

	current, dirty, err := migrator.Version()
	fresh := errors.Is(err, migrate.ErrNilVersion)
	if err != nil && !fresh {
		return err
	}
	if dirty {
		return fmt.Errorf("schema change %d was interrupted; restore the latest backup of %s", current, env.Name)
	}
	if !fresh && current > latest {
		return fmt.Errorf("%s is at schema version %d, but this code only knows version %d; update the code", env.Database, current, latest)
	}
	if !fresh && current == latest {
		return nil
	}

	if !fresh {
		path, err := Backup(env)
		if err != nil {
			return fmt.Errorf("the schema wasn't changed because the backup failed: %w", err)
		}
		log.Printf("Backed up %s to %s before changing the schema", env.Name, path)
	}

	if err := migrator.Up(); err != nil {
		return errors.Join(fmt.Errorf("the schema change failed: %w", err), clearFailure(migrator))
	}
	log.Printf("%s is now at schema version %d", env.Database, latest)
	return nil
}

func latestVersion(files source.Driver) (uint, error) {
	version, err := files.First()
	if err != nil {
		return 0, err
	}
	for {
		next, err := files.Next(version)
		if errors.Is(err, fs.ErrNotExist) {
			return version, nil
		}
		if err != nil {
			return 0, err
		}
		version = next
	}
}

func clearFailure(migrator *migrate.Migrate) error {
	failed, dirty, err := migrator.Version()
	if err != nil || !dirty {
		return err
	}
	previous := int(failed) - 1
	if previous < 1 {
		previous = -1
	}
	return migrator.Force(previous)
}
