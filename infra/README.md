# Infrastructure

Two programs in [Pulumi](https://www.pulumi.com/docs/) say what Geonosis rents.
They create nothing until a person runs `pulumi up`.

| Folder | Holds |
| --- | --- |
| [bootstrap](bootstrap) | The bucket for the state of the other program, and the key that encrypts its secrets. Made once. |
| [cloud](cloud) | The machine and its data disk, the network, the backups, the alert and the rules of the `main` branch |

You need the [Pulumi CLI](https://www.pulumi.com/docs/install/) and a sign-in to
the AWS account. Each program lists its settings in `Pulumi.example.yaml`. Git
ignores the filled copy, because this repo is public.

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
- **GitHub.** Pulumi takes over the ruleset that exists. A preview compares
  it with GitHub each time. If it shows a change that you did not make in the
  code, someone changed it on GitHub. `pulumi up` would undo that, so correct
  the code first.

Nothing can call the machine. Open a shell through AWS, with its
[plugin for sessions](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html):

```bash
aws ssm start-session --target <instanceId>
```

## What cannot be deleted

Pulumi refuses to delete the state, its key, the data disk and the backups. To
delete one on purpose, run `pulumi state unprotect`, and then delete it in AWS.

**Nobody can delete a backup before its retention ends**, not even AWS support.
A long retention is a cost that you cannot take back. The machine can only add
backups. A person downloads one with their own sign-in.
