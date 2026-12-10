# pi-burst

A small extension for Pi and Oh My Pi that turns on fast/ultrafast for a short burst after each message.

That way, quick back-and-forth chats stay snappy without burning credits on long-running tasks. After the burst window (60s by default), requests drop back to normal speed.

![Speed picker in Pi](speed-picker.png)

## Installation

**Pi**

```sh
pi install npm:pi-burst
```

**Oh My Pi** _(requires `pi-burst` > 1.0.0)_

```sh
omp plugin install pi-burst
```

## Usage

Once installed, `auto` mode is on by default. Whenever you send a message, `pi-burst` enables `fast` mode for 60 seconds and shows a small indicator in the footer while the boost is active.

To change the speed for the current chat, press `Ctrl+Alt+S` or run:

- `/speed` in Pi (`Auto`, `Off`, `Fast`, `Ultrafast`)
- `/burst` in Oh My Pi (`Auto`, `Off`)

If you pick `Ultrafast` on a model that only supports `Fast`, it automatically falls back to `Fast`.

## Configuration

### Pi

Add a `pi-burst` block to `~/.pi/agent/settings.json` (global) or `.pi/settings.json` (project) and run `/reload`:

```json
{
  "pi-burst": {
    "mode": "auto",
    "autoTier": "fast",
    "autoSeconds": 60
  }
}
```

Available options:

- `mode`: `auto` or `off` (Pi also supports `fast` and `ultrafast`)
- `autoTier`: `fast` or `ultrafast` (which tier `auto` mode uses during the burst)
- `autoSeconds`: how many seconds the burst lasts after each message (default: `60`)
- `models`: optional map to add, cap, or disable specific models, e.g. `{ "openai/my-model": "fast" }`. Keys must be exact `openai/...` or `openai-codex/...` model IDs, and values can be `fast`, `ultrafast`, or `off`.

### Oh My Pi

Change settings via the CLI, for example:

```sh
omp plugin config set pi-burst autoSeconds 30
```

For project-specific defaults, put the same `pi-burst` config under `settings` in `.omp/plugin-overrides.json`.
