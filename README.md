# pi-burst

A speed picker for Pi and Oh My Pi. By default, **Auto** uses Fast for requests started in the first 60 seconds after each message you send. Tool calls don't restart the timer.

## Get started

| Host                        | Install                       |
| --------------------------- | ----------------------------- |
| Pi                          | `pi install npm:pi-burst`     |
| Oh My Pi (pi-burst > 1.0.0) | `omp plugin install pi-burst` |

In Pi, `/speed` opens the full picker: **Auto**, **Off**, **Fast**, or **Ultrafast**. In Oh My Pi, `/burst` switches automatic boosts between **Auto** and **Off**; use the native `/fast` and `/ultrafast` commands for manual speed. **Ctrl+Alt+S** opens the picker in either host.

![Speed picker with Auto selected in Pi](speed-picker.png)

A ⚡︎ in the footer means Auto is boosting. On Fast-only models, Ultrafast uses Fast. In Oh My Pi, a native tier takes precedence; **Off** disables only automatic boosts.

## Change the defaults

**Pi:** Edit `~/.pi/agent/settings.json` for all chats or `.pi/settings.json` for one trusted project, then run `/reload`:

```json
{
  "pi-burst": {
    "mode": "auto",
    "autoTier": "fast",
    "autoSeconds": 60
  }
}
```

`mode`: `auto` or `off` (Pi also accepts `fast` and `ultrafast`). `autoTier`: `fast` or `ultrafast`. `autoSeconds`: a positive whole number.

To cap or add a model, set `"models": { "openai/my-model": "fast" }` under `pi-burst`. Use an exact `openai` or `openai-codex` model ID and a limit of `fast`, `ultrafast`, or `off`.

**Oh My Pi:** Use `omp plugin config set pi-burst autoSeconds 30` to change the window. For project defaults, put the same `pi-burst` object under `settings` in `.omp/plugin-overrides.json`.
