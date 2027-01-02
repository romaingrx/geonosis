# Infrastructure

Two programs in [Pulumi](https://www.pulumi.com/docs/) say what Geonosis rents.
They create nothing until a person runs `pulumi up`. The folder
[machine](machine) holds what runs on that machine, or on a virtual one.

| Folder | Holds |
| --- | --- |
| [bootstrap](bootstrap) | The bucket for the state of the other program, and the key that encrypts its secrets. Made once. |
| [cloud](cloud) | The machine and its data disk, the network, the backups, the alert, and the settings of the GitHub repository with the rules of `main` |

You need the [Pulumi CLI](https://www.pulumi.com/docs/install/) and a sign-in to
the AWS account. Each program lists its settings in `Pulumi.example.yaml`. Git
ignores the filled copy, because this repo is public.

## Set up a machine

[setup.sh](machine/setup.sh) makes a fresh Ubuntu 26.04 run core, the gateway,
Postgres and k3s with gVisor. On a Mac with Apple silicon, make a virtual machine
for it with [Lima](https://lima-vm.io). [Nix](https://nixos.org) with flakes opens a
shell that has it:

```bash
nix develop ./infra/machine
```

In that shell, start the machine, then open a shell in the machine:

```bash
limactl start --name geonosis infra/machine/lima.yaml
limactl shell --workdir / geonosis
```

It takes 16 GB of memory while it runs. Give it another size with `--memory`.
On the machine, get the code and save an API key of Anthropic. The second
command waits for the key: paste it, press Enter, then Ctrl-D.

```bash
sudo git clone https://github.com/romaingrx/geonosis /opt/geonosis
sudo install -D --mode 600 /dev/stdin /etc/geonosis/gateway/anthropic
sudo /opt/geonosis/infra/machine/setup.sh <your GitHub login>
```

The API for people then answers on port 4000, also on the Mac. `just web` there
shows the page. Run `setup.sh` again after you pull new code or write another key.

### Let core work on issues

Until you do this, core only answers people.

1. Make a GitHub App, as which core works. The command prints an address. Open it,
   confirm on GitHub, then choose the repos of your products, also those with the
   hidden checks:
   `sudo /opt/geonosis/infra/machine/create-app.sh geonosis-<your GitHub login>`
   From then on you sign in to the page with the GitHub account that made it.
2. To replace a [default](machine/core/loop-defaults.env), write it to
   `/etc/geonosis/loop.env`, where the command saved the id of the app.
3. Write the agents, the workflow and each product to `/etc/geonosis/factory`, like
   [this folder](machine/tests/factory). The owner is your GitHub login. A product can
   replace an agent of its workflow: `agents = { builder = "<name>" }`. Core reads the
   folder when it starts. An issue keeps the version that it began with, until its
   owner moves it on the page. On a machine that has `/etc/geonosis/products`, first
   copy those values unchanged and start core once, because open issues go on with them.
   See below for a product without hidden checks.
4. Import the image of each product, because a pod never downloads one:
   `sudo docker save <image> | sudo k3s ctr images import -`
   Geonosis itself has [one](../.agents/Dockerfile). Build it from the commit that the
   machine runs: `git archive HEAD | sudo docker build --file .agents/Dockerfile --tag geonosis-sandbox:1 -`
5. Run `setup.sh` again. It says when a setting is missing.

A product can go without hidden checks. Then a reviewer and the checks that its repo runs
on GitHub judge each change. In its `product.toml`, write `proof = "repo-checks"` and
leave out `checks_repo` and `program`. Its workflow names no `checker`. Before that:

- Main of every repo of the product must require at least one check, in a rule on GitHub.
  Otherwise nothing lands. Never let the app bypass the rules of main. Use GitHub Actions
  or another app with check runs: core does not see why an older commit status failed.
- List what decides how the checks run under `safeguards` in `architecture.toml`: their
  scripts, package manifests and test settings. A change of them then waits for a yes.
- Copy the database before the first product does this. An older version of core cannot
  read such a product. Issues that are open keep their hidden checks.

The address of the command must open in your browser on port 4004. A virtual
machine from before that port was in [lima.yaml](machine/lima.yaml) gets it with
`limactl edit`. For another machine, forward it with `ssh -L 4004:127.0.0.1:4004`.

Only the account that made the app can install it, so make one by hand for an
organization, with [these rights](../crates/server/src/github/rights.rs). Write
`GEONOSIS_GITHUB_APP=<id>` to `/etc/geonosis/loop.env`, and paste its private key:
`sudo install -D --mode 600 /dev/stdin /etc/geonosis/github.pem`

People sign in to the page through the same app. An app that you made by hand, or
before Geonosis had a sign-in, needs two more steps on its page on GitHub:

1. Add the callback URL `http://127.0.0.1:5173/api/session/github/callback`.
2. Generate a client secret, and paste it:
   `sudo install -D --mode 600 /dev/stdin /etc/geonosis/github.secret`

Then run `setup.sh` again, and open the page at `http://127.0.0.1:5173`. A private
app of a person lets in only that person. With the app of an organization, everyone for
whom core ever started can sign in, but only the person of the last start is an admin.

A browser sends the sign-in to every port of `127.0.0.1`, so open other local pages
at `localhost`.

When a later version needs another right, core does not start, and its error links
to the page where you add or accept it. Core waits for the checks that main
requires, and sees only a failed check run, not a failed commit status.

## Make the state bucket, once

```bash
pnpm install
cd infra/bootstrap
pulumi login --local
pulumi stack init main
cp Pulumi.example.yaml Pulumi.main.yaml
```

Fill in `Pulumi.main.yaml`, then read the preview before you create anything:

```bash
pulumi preview
pulumi up
```

Save the output of `pulumi stack export` and the passphrase with your
passwords. Without them Pulumi forgets this bucket, but the bucket stays.

## Rent the machine

Use the two outputs of the first program. The provider for GitHub reads a token
from `GITHUB_TOKEN`, which needs the right to change the settings of the repo.

```bash
cd infra/cloud
pulumi login 's3://<stateBucket>?region=<region>'
pulumi stack init main --secrets-provider='awskms://<secretsKey>?region=<region>'
```

Copy the settings into `Pulumi.main.yaml`, below the key that Pulumi wrote
there. Then preview, and create only what a person approved.

- **Processor.** The image and the instance type must have the same one, Arm or
  x86. Canonical lists the [ids of its images](https://documentation.ubuntu.com/aws/aws-how-to/instances/find-ubuntu-images/).
- **Alert.** AWS sends an email to confirm the address. No alert arrives before
  someone accepts it. The first alert is probably lost: the alarm starts at
  once, because there is no ping yet, and it does not send twice. So test the
  email when the server runs: stop the ping until it arrives, after about 12 minutes.
- **GitHub.** Pulumi takes over the repository and the ruleset that exist. The
  first preview adds `hawk` to the required checks. A preview always compares
  with GitHub. If a later one shows a change that you did not make in the code,
  someone changed it on GitHub. `pulumi up` would undo that, so correct the code
  first.

Nothing can call the machine. Open a shell through AWS, with its
[plugin for sessions](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html):

```bash
aws ssm start-session --target <instanceId>
```

## What cannot be deleted

Pulumi refuses to delete the state, its key, the data disk, the backups and the
GitHub repository. To delete one on purpose, run `pulumi state unprotect`, and
then delete it in AWS or on GitHub.

**Nobody can delete a backup before its retention ends**, not even AWS support.
A long retention is a cost that you cannot take back. The machine can only add
backups. A person downloads one with their own sign-in.
