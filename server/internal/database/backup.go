package database

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"fin/server/internal/config"
)

const (
	dumpHeader = "PGDMP"

	dumpScript = `set -euo pipefail; IFS= read -r PGPASSWORD; export PGPASSWORD; exec pg_dump -U "$1" -d "$1" --format=custom`

	restoreScript = `set -euo pipefail; umask 077; IFS= read -r PGPASSWORD; export PGPASSWORD; script=$(mktemp); trap 'rm -f "$script"' EXIT; printf '%s\n' "$2" > "$script"; pg_restore --no-owner --no-privileges --file=- >> "$script"; psql -X -q -U "$1" -d "$1" -v ON_ERROR_STOP=1 --single-transaction --output=/dev/null --file="$script"`

	dropTables = `DO $$ DECLARE target text; BEGIN FOR target IN SELECT format('%I.%I', schemaname, tablename) FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE 'DROP TABLE IF EXISTS ' || target || ' CASCADE'; END LOOP; END $$;`
)

func Backup(env config.Environment) (string, error) {
	if err := os.MkdirAll(env.BackupDir(), 0o700); err != nil {
		return "", err
	}
	name := fmt.Sprintf("%s-%s.dump", env.Name, time.Now().Format("20060102-150405"))
	path := filepath.Join(env.BackupDir(), name)
	partial := path + ".partial"

	file, err := os.OpenFile(partial, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return "", err
	}
	err = errors.Join(
		runInContainer(env, strings.NewReader(""), file, dumpScript, env.Database),
		file.Sync(),
		file.Close(),
	)
	if err == nil {
		err = CheckDump(partial)
	}
	if err != nil {
		os.Remove(partial)
		return "", err
	}
	return path, os.Rename(partial, path)
}

func Restore(env config.Environment, path string) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	return runInContainer(env, file, io.Discard, restoreScript, env.Database, dropTables)
}

func CheckDump(path string) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()

	header := make([]byte, len(dumpHeader))
	if _, err := io.ReadFull(file, header); err != nil || string(header) != dumpHeader {
		return fmt.Errorf("%s is not a backup file", path)
	}
	return nil
}

func runInContainer(env config.Environment, input io.Reader, output io.Writer, script string, args ...string) error {
	full := []string{"compose", "-f", env.ComposeFile(), "exec", "-T", "postgres", "bash", "-c", script, "fin"}
	command := exec.Command("docker", append(full, args...)...)

	var problems bytes.Buffer
	command.Stdin = io.MultiReader(strings.NewReader(env.Password+"\n"), input)
	command.Stdout = output
	command.Stderr = &problems

	if err := command.Run(); err != nil {
		if message := strings.TrimSpace(problems.String()); message != "" {
			return errors.New(message)
		}
		return err
	}
	return nil
}
