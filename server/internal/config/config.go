package config

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/joho/godotenv"

	"fin/server/internal/console"
)

const (
	Stage = "stage"
	Prod  = "prod"
)

type Environment struct {
	Name     string
	Database string
	Password string
	Root     string
}

func Load(name string) (Environment, error) {
	root, err := findRoot()
	if err != nil {
		return Environment{}, err
	}

	env := Environment{Name: name, Database: "fin_" + name, Root: root}
	if name == Prod {
		env.Password, err = console.ReadHidden("Prod database password: ")
	} else {
		env.Password, err = stagePassword(root)
	}
	if err != nil {
		return Environment{}, err
	}
	if env.Password == "" {
		return Environment{}, errors.New("the database password is empty")
	}
	return env, nil
}

func (e Environment) ComposeFile() string {
	return filepath.Join(e.Root, "compose.yaml")
}

func (e Environment) BackupDir() string {
	return filepath.Join(e.Root, "backups")
}

func stagePassword(root string) (string, error) {
	values, err := godotenv.Read(filepath.Join(root, ".env"))
	if err != nil {
		return "", fmt.Errorf("can't read .env: %w", err)
	}
	if values["STAGE_DB_PASSWORD"] == "" {
		return "", errors.New("STAGE_DB_PASSWORD is missing from .env")
	}
	return values["STAGE_DB_PASSWORD"], nil
}

func findRoot() (string, error) {
	folder, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if _, err := os.Stat(filepath.Join(folder, "compose.yaml")); err == nil {
			return folder, nil
		}
		parent := filepath.Dir(folder)
		if parent == folder {
			return "", errors.New("can't find compose.yaml; run this from inside the project folder")
		}
		folder = parent
	}
}
