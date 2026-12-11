# A notification channel that reaches the owner when he is away from the Mac

`./director notify` sends a local alert (a macOS notification) by default, and it does not arrive if the owner is outside the house. It accepts a command from the owner instead of the notification: `--command` is a JSON array, to which the director appends the alert text, then the title, as the last two arguments. This is enough for any channel, and it needs no change to the tool. The decision is the owner's: which channel, and activating it in his own words.

## Option one (recommended): ntfy on the phone, with no account and no key

- **How it works:** the Mac sends the alert to the public ntfy.sh server, on a "topic" with a long random name, and the ntfy app on the phone subscribes to the same topic, so the alert arrives immediately.
- **What is sent:** the alert text (the task name, the reason for the stop, and the project title). No secrets and no code.
- **Privacy:** the ntfy documentation says that the topic name is the password, so whoever knows it can read the alerts. Make it random and long, as below, and do not publish it.
- **Cost:** no registration, no key, and no purchase.

Make the name once, in Terminal on the Mac (Node is already there for the package; nothing else is installed):

```
node -e "console.log(require('node:crypto').randomBytes(12).toString('hex'))"
```

It prints 24 random hexadecimal characters (digits and the letters a to f). That name goes in two places: the topic you subscribe to on the phone (step 1) and the command on the Mac (step 2), each time in place of `<your-topic>`. In the commands below `<your-topic>` is left without quotes on purpose: if it is not replaced, the shell reads `<` and `>` as redirections, the alert command fails and `notify --test` says so ("the notification command failed"), instead of sending your alerts to a topic of that name, which anyone can read.

1. On the phone: install the ntfy app, and subscribe to the topic `<your-topic>` (the default server is ntfy.sh).
2. In Terminal on the Mac, for each manager (the two manager folders below are examples; write your own):

```
cd "/Users/owner/director-managers/news-radar" && ./director notify --on --command '["sh","-c","curl -fsS --data-binary \"$2: $1\" https://ntfy.sh/<your-topic> >/dev/null","pd"]' --owner-said "فعّل التنبيه على جوالي عبر ntfy" && ./director notify --test
```

```
cd "/Users/owner/director-managers/csvstat" && ./director notify --on --command '["sh","-c","curl -fsS --data-binary \"$2: $1\" https://ntfy.sh/<your-topic> >/dev/null","pd"]' --owner-said "فعّل التنبيه على جوالي عبر ntfy" && ./director notify --test
```

`--test` sends a test alert. If the phone receives it, the channel works. The title is sent inside the message text and not in an HTTP header, because the title contains non-Latin characters.

## Option two: an iMessage to yourself

- **How it works:** the Mac sends a message through the Messages app to your number or your Apple ID email. No third party apart from Apple.
- **What it needs:** the Messages app signed in on the Mac, and your own number (I do not know it, so this command cannot be pasted as it is).
- **The first time:** macOS asks for permission "Control of Messages" for the program that runs the manager.

The command, once you have written your number in place of `+9665XXXXXXXX` in the text:

```
./director notify --on --command '["osascript","-e","on run argv","-e","tell application \"Messages\" to send ((item 2 of argv) & \": \" & (item 1 of argv)) to participant \"+9665XXXXXXXX\" of (1st account whose service type = iMessage)","-e","end run"]' --owner-said "فعّل التنبيه برسالة لنفسي"
```

## What has not been tested

Neither option has been run on the owner's machine. What was tested is the custom-command mechanism itself (the package tests).
