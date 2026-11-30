# CVS updates

CVS.app checks GitHub for published versions and offers an update. The CVS menu also contains **Check for Updates…**. Installation happens when the player chooses to install and restart.

Sparkle verifies the update with the public key embedded in the app. The matching private signing key stays in the publishing Mac's login Keychain under the account `cvs-simulator`. Preserve that Keychain when moving to a different Mac.

## Small first-install download

Share [CVS-Installer.zip](https://github.com/jaikaar15/cvs-downloads/releases/latest/download/CVS-Installer.zip). It is about 50 KB and downloads the current signed app from GitHub when the user clicks Install. It verifies the archive before extracting it into `~/Applications/CVS.app`. It needs no GitHub login, Node, or developer tools. An existing updater-enabled CVS copy is opened instead of downloaded again.

The initial app download is currently about 207 MB compressed. Future updates use Sparkle patches when available. Apple silicon and macOS 13 or later are required. The installer and app are not Apple notarized.

Build the installer independently with `native/build-installer.sh`; each published release also includes a fresh `CVS-Installer.zip`.

## Publish a version

Run from the CVS source folder on the publishing Mac.

```sh
python3 native/release.py 0.2.1 /absolute/path/to/release-notes.txt --publish
```

Use a new three-part version on each release. The command runs the game tests, builds the app, signs its archive, creates patches from up to five previous releases, verifies those signatures, uploads a draft GitHub release, then publishes it after all files have uploaded. Omitting `--publish` prepares the files locally.

Commit and push source changes to the private source repository for backup and CI. Built apps, the runtime, downloaded tools, caches, and the intro video are excluded from source history. The model files are in the private repository.

GitHub checks TypeScript and all game tests. The local release command also enforces the performance thresholds on the publishing Mac; hosted runner CPU speed is variable.

The downloads repository is configured in `native/updates.json`. Each release contains the complete app archive, applicable delta patches, and `appcast.xml`. The installed app reads the latest release's feed over HTTPS. Existing feed entries retain their version-specific download URLs.

Keep the `.releases` directory when possible. It caches the canonical released archives used to create patches. On another publishing Mac, the release command can download recent archives from GitHub.

## Build from source

Install Node 24 and Apple's Command Line Tools, then run `npm ci`. Restore the intro from an installed app with `native/restore-media.sh /absolute/path/to/CVS.app`, or run `native/restore-media.sh` to fetch the latest release. Build with `native/build.sh`. The build downloads the pinned Sparkle SDK and verifies its SHA-256 digest if it is missing.

Both the native app and Sparkle tools target macOS. Current CVS builds target Apple silicon.

## Download sizes

Delta patches reuse the existing intro, runtime, models, and other matching files. Their size depends on the changes in each version. A new intro movie can make a patch considerably larger.

The initial updater-enabled app is a full installation. Sparkle also falls back to the full archive if no compatible delta is available or a patch cannot be applied. Keep canonical release archives unmodified so installed versions match their delta baselines.
