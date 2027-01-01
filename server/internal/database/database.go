package database

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/stdlib"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"fin/server/internal/config"
)

const address = "127.0.0.1:5433"

func Open(env config.Environment) (*gorm.DB, error) {
	settings, err := connectionConfig(env)
	if err != nil {
		return nil, err
	}

	pool := stdlib.OpenDB(*settings)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := pool.PingContext(ctx); err != nil {
		pool.Close()
		return nil, explainConnection(env, err)
	}

	return gorm.Open(postgres.New(postgres.Config{Conn: pool}), &gorm.Config{
		Logger: logger.New(log.New(os.Stderr, "", log.LstdFlags), logger.Config{
			SlowThreshold:             time.Second,
			LogLevel:                  logger.Warn,
			IgnoreRecordNotFoundError: true,
			ParameterizedQueries:      true,
		}),
	})
}

func connectionConfig(env config.Environment) (*pgx.ConnConfig, error) {
	target := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(env.Database, env.Password),
		Host:     address,
		Path:     "/" + env.Database,
		RawQuery: "sslmode=disable",
	}
	settings, err := pgx.ParseConfig(target.String())
	if err != nil {
		return nil, errors.New("the database connection settings are invalid")
	}
	return settings, nil
}

func explainConnection(env config.Environment, err error) error {
	var refused *pgconn.PgError
	if errors.As(err, &refused) && refused.Code == "28P01" {
		return fmt.Errorf("wrong password for %s", env.Database)
	}
	return fmt.Errorf("can't connect to %s on %s; is Postgres running? (docker compose up -d --wait): %w", env.Database, address, err)
}
