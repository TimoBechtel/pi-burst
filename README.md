# pi-burst

A speed picker for Pi. By default, **Auto** uses Fast for the first 60 seconds after each message you send, then returns to normal speed for longer tasks.

## Get started

```sh
pi install npm:pi-burst
```

Open `/speed` or press **Ctrl+Alt+S**. Choose **Auto**, keep **Fast** or **Ultrafast** on, or select **Off**. Pi remembers your choice for this chat. A ⚡︎ in the footer means Auto is boosting.

![Speed picker with Auto selected in Pi](speed-picker.png)

On Fast-only models, Ultrafast uses Fast.

## Change the defaults

Edit `~/.pi/agent/settings.json` for all chats or `.pi/settings.json` for one trusted project, then run `/reload`:

```json
{
  "pi-burst": {
    "mode": "auto",
    "autoTier": "fast",
    "autoSeconds": 60
  }
}
```

`mode`: `auto`, `fast`, `ultrafast`, or `off`. `autoTier`: `fast` or `ultrafast`. `autoSeconds`: a positive whole number.

To cap or add a model, set `"models": { "openai/my-model": "fast" }` under `pi-burst`. Use an exact `openai` or `openai-codex` model ID and a limit of `fast`, `ultrafast`, or `off`.
