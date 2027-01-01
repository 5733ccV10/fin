package console

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"

	"golang.org/x/term"
)

var input = bufio.NewReader(os.Stdin)

func ReadLine(prompt string) (string, error) {
	fmt.Fprint(os.Stderr, prompt)
	line, err := input.ReadString('\n')
	if err != nil {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

func ReadHidden(prompt string) (string, error) {
	descriptor := int(os.Stdin.Fd())
	if term.IsTerminal(descriptor) {
		fmt.Fprint(os.Stderr, prompt)
		typed, err := term.ReadPassword(descriptor)
		fmt.Fprintln(os.Stderr)
		return string(typed), err
	}

	if err := setEcho("-echo"); err != nil {
		return "", errors.New("this terminal can't hide the password; use the VS Code terminal, or put winpty in front of the command")
	}
	defer fmt.Fprintln(os.Stderr)
	defer setEcho("echo")
	return ReadLine(prompt)
}

func setEcho(mode string) error {
	command := exec.Command("stty", mode)
	command.Stdin = os.Stdin
	return command.Run()
}
