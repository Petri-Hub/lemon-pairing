# Security Policy

## Supported Versions

This is a personal project — there's only one version (`main`). If something needs fixing, it gets fixed there.

## Reporting a Vulnerability

If you find a security issue, please tell me privately instead of posting it publicly. Use GitHub's [private vulnerability reporting](https://github.com/Petri-Hub/lemon-pairing/security/advisories/new) or send an email to [fernando.petri01@gmail.com](mailto:fernando.petri01@gmail.com), with:

- What you found
- How to reproduce it
- Any relevant config or logs (make sure to remove passwords, tokens and signing keys first)

This project drives Roblox Studio on someone else's computer, so reports about the pairing page, the signed token, or the relay's allowlist are especially welcome.

## What happens next

1. I'll check the report and confirm the issue
2. I'll write and test a fix
3. I'll merge the fix into `main`
4. I'll let you know when it's live

## Security model

The threat model, the defense for each threat, and the rows still open are in [THREAT-MODEL.md](THREAT-MODEL.md). Read it before changing the protocol, the policy lists, or anything that decides who may reach a Studio.

## Suggestions

If you have ideas on how to improve this policy, feel free to open a pull request.
