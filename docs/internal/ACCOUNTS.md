# Account pool (internal)

Internal and experimental: off unless `SANCHALAK_EXPERIMENTAL=accounts` is set. Not documented for users and not supported.

Using several accounts to get past a provider's usage limit can get those accounts terminated (see Vendor terms below). Keep this for our own use; don't advertise it.

## Changelog entry (was in Unreleased)

- **Several accounts for one CLI (`sanchalak accounts`).** Codex CLI, Claude Code and (on Linux only) Antigravity CLI providers can hold an ordered list of signed-in accounts in the global config: a quota hit cools that account down until its reported reset (durations up to 7 days, clock dates up to 31 days) and the run moves to the next account before the next provider. You add and sign in each account yourself with `sanchalak accounts add …` and `sanchalak accounts login …`: Codex and Claude use the CLI's own flow with the terminal attached, while Antigravity opens agy for `/login`, with a separate home folder and no keyring so each login stays apart and a worker there sees an empty home. Sanchalak never reads login files or automates a web sign-in. The Providers page marks each supporting CLI with a people badge and has an Accounts block with a Sign in dialog that copies the exact login command; `sanchalak accounts` and `sanchalak cooldown` show state, and `sanchalak_status` only reads it. The first add prints the vendor terms note, including Google's links for Antigravity, whose terms forbid access through third-party tools. See docs/PROVIDERS.md for the links.

## Surfaces row (was in docs/SURFACES.md)

| Several signed-in accounts for one CLI (Codex, Claude Code): add, sign in, check, order | `sanchalak accounts [add\|login\|check\|rename\|rm\|order\|on\|off]` | — *accounts are your own logins: sanchalak_status shows them, only you change them* | `GET /api/accounts` |

## Several accounts for one CLI (was in docs/PROVIDERS.md)

Codex CLI (`codex-cli`), Claude Code (`claude-cli`) and Antigravity CLI (`antigravity-cli`) can each keep several signed-in accounts. The provider stays once in your role chains; Sanchalak expands it into one rotation entry per enabled account, in the order you set. An account is the same CLI pointed at its own config folder, with its own login, cooldown and parallel slot. Antigravity accounts are **Linux only** (its keyring is reached over D-Bus there); on other systems `sanchalak accounts add antigravity-cli …` is refused.

Accounts are per person, so they are stored in your global config (`~/.config/sanchalak/config.json`), not in a project. This is what `accounts add`, `order` and `off` write:

```json
"providers": {
  "codex-cli": {
    "accounts": [
      { "label": "default" },
      { "label": "work2" },
      { "label": "spare", "enabled": false }
    ]
  }
}
```

`default` means your normal login (`~/.codex`, `~/.claude`, or agy's usual home and keyring): Sanchalak never signs it in or out and keeps no folder for it; the first account you add keeps it first. Turn it off if you want only the pool's accounts used. Other labels are 1–32 characters, lowercase letters, digits, `-` and `_`, starting with a letter or digit, and must be unique for that provider.

Add an account, then sign in yourself in a terminal:

```bash
sanchalak accounts add codex-cli work2
sanchalak accounts login codex-cli work2          # Codex CLI's own sign-in, terminal attached
sanchalak accounts login codex-cli work2 --device # Codex only: device authentication
```

Sanchalak prepares the account's folder, runs the CLI's own `login` command with the terminal attached (the CLI talks to you directly), then runs its own `status` command and saves only a yes/no. It never opens a browser for you.

Antigravity has no `login` command: `sanchalak accounts login antigravity-cli work2` opens agy's own screen instead — type `/login`, sign in with this account's Google account in your browser, then `/quit`. Its account is a separate home folder with the keyring disabled (D-Bus points nowhere), so agy falls back to a token file under that home: each login stays apart, and tools a worker runs there see an empty home. Sanchalak then runs agy's status command (`-p /usage`) and reads only its exit code. `--device` applies to Codex only.

| Command | What it does |
|---|---|
| `sanchalak accounts [<provider>]` | List provider, label and state: ready, cooling down until a time, needs sign-in, off or not checked, with the until/reason |
| `sanchalak accounts add <provider> <label>` | Add an account and create its folder |
| `sanchalak accounts login <provider> <label> [--device]` | Sign in via the CLI itself, then check (`--device` applies to Codex only) |
| `sanchalak accounts check <provider> [<label>]` | Ask the CLI's status command (all accounts when no label is given) |
| `sanchalak accounts rename <provider> <from> <to>` | Rename the label and move its folder |
| `sanchalak accounts rm <provider> <label> [--yes]` | Delete the account, its folder and its login; asks first unless `--yes` (`default` cannot be removed) |
| `sanchalak accounts order <provider> <label,label,…>` | Set the rotation order |
| `sanchalak accounts on\|off <provider> <label>` | Turn an account on or off without deleting it |

When an account hits a quota, it cools down until the reset time the CLI reported — durations (`resets in 2h`) are capped at 7 days, clock dates (`Try again at 3:05 PM.`, `resets Nov 24, 9am`, agy's `resets at 2026-11-23T09:00:00Z`) at 31 days — or for `settings.cooldownMinutes` (30 by default). The next enabled account of the same CLI takes over; only when those are used does the run move on to the next provider in the chain. `sanchalak cooldown` lists each account's cooldown as `codex-cli [work2]` (and `codex-cli [work2]@<model>` for a model cooldown). Clear one with `sanchalak cooldown --clear codex-cli#work2`, or a provider and all its accounts with `sanchalak cooldown --clear codex-cli`.

`sanchalak ui` → Providers marks each CLI that can hold accounts with a small **people badge** (the count appears once there is more than one), and has an **Accounts** block under Codex CLI, Claude Code and Antigravity CLI (Linux): rows show the label, state (ready, cooling down until a time, needs sign-in, off or not checked) and buttons for Check, Rename, Remove (with confirmation), reordering and on/off; **Add account** asks for a label. Since sign-in needs a terminal, an unchecked or needs-sign-in account has a **Sign in** button: it opens a dialog with the exact `sanchalak accounts login …` command, a copy button and **Check now** (for Antigravity the dialog also shows the `/login` hint).

Sanchalak never reads, copies or prints what a CLI keeps in an account folder (such as `auth.json`, `.credentials.json` or agy's token file), never sends it anywhere, and never automates a web sign-in. It creates the folder, uses the CLI's own commands and reads only their exit codes.

### Vendor terms

No vendor we checked explicitly allows rotating accounts to get past a usage limit. Use only accounts you own, and read the current terms before adding several:

- OpenAI — https://openai.com/policies/terms-of-use/
- Anthropic — https://www.anthropic.com/legal/consumer-terms · https://www.anthropic.com/legal/aup
- Claude Code — https://code.claude.com/docs/en/legal-and-compliance
- Google — https://policies.google.com/terms · https://antigravity.google/terms (Antigravity's terms forbid accessing the service through third-party tools)

The first `sanchalak accounts add` prints a short version of this note once; when that first account is for Antigravity, it prints Google's links too.
