# pi-burst

A speed picker for Pi and Oh My Pi with auto burst mode that uses fast/ultrafast for the first 60s after any user message.

## Get started

| Host                        | Install                       |
| --------------------------- | ----------------------------- |
| Pi                          | `pi install npm:pi-burst`     |
| Oh My Pi (pi-burst > 1.0.0) | `omp plugin install pi-burst` |

In Pi, `/speed` opens the full picker. In Oh My Pi, `/burst` switches automatic boosts. **Ctrl+Alt+S** opens the picker in either host.

![Speed picker with Auto selected in Pi](speed-picker.png)

On Fast-only models, Ultrafast falls back to Fast.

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

`mode`: `auto` or `off` (Pi also accepts `fast` and `ultrafast`). `autoTier`: `fast` or `ultrafast`.

To cap or add a model, set `"models": { "openai/my-model": "fast" }` under `pi-burst`. Use an exact `openai` or `openai-codex` model ID and either `fast`, `ultrafast`, or `off`.

**Oh My Pi:** Use `omp plugin config set pi-burst autoSeconds 30` to change the window. For project defaults, put the same `pi-burst` object under `settings` in `.omp/plugin-overrides.json`.
