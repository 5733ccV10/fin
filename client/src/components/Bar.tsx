import { useVisibleCommands } from "../keyboard";
import { message, useStore } from "../store";

const keyNames: Record<string, string> = { Delete: "Del", Escape: "Esc" };

function nameOf(key: string): string {
  return keyNames[key] ?? (key.length === 1 ? key.toUpperCase() : key);
}

export function Bar() {
  const commands = useVisibleCommands();
  const text = useStore(message);
  return (
    <footer className="bar">
      <div className="commands">
        {commands.map((command) => (
          <button
            key={command.key}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={command.run}
          >
            <kbd>{nameOf(command.key)}</kbd>
            {command.label}
          </button>
        ))}
      </div>
      <p className="status" role="status">
        {text}
      </p>
    </footer>
  );
}
