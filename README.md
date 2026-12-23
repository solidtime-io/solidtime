# solidtime - The modern Open-Source TimeTracker

[![GitHub License](https://img.shields.io/github/license/solidtime-io/solidtime?style=flat-square)](https://github.com/solidtime-io/solidtime/blob/main/LICENSE.md)
[![Codecov](https://img.shields.io/codecov/c/github/solidtime-io/solidtime?style=flat-square&logo=codecov)](https://codecov.io/gh/solidtime-io/solidtime)
![GitHub Actions Unit Tests Status](https://img.shields.io/github/actions/workflow/status/solidtime-io/solidtime/phpunit.yml?style=flat-square)
![PHPStan badge](https://img.shields.io/badge/PHPStan-Level_7-blue?style=flat-square&color=blue)

![Screenshot of the solidtime application with header: solidtime - The modern Open-Source Time Tracker](docs/solidtime-banner.png "solidtime Banner")

solidtime is a modern open-source time tracking application for Freelancers and Agencies.

## Features

 - Time tracking: Track your time with a modern and easy-to-use interface
 - Projects: Create and manage projects and assign project members
 - Tasks: Create and manage tasks and assign tasks to projects
 - Clients: Create and manage clients and assign clients to projects
 - Billable rates: Set billable rates for projects, project members, organization members and organizations 
 - Multiple organizations: Create and manage multiple organizations with one account
 - Roles and permissions: Create and manage organizations
 - Import: Import your time tracking data from other time tracking applications (Supported: Toggl, Clockify, Timeentry CSV)

## Self Hosting

If you are looking into self-hosting solidtime, you can find the guides [here](https://docs.solidtime.io/self-hosting/intro)

We also have an examples repository [here](https://github.com/solidtime-io/self-hosting-examples)

If you do not want to self-host solidtime or try it out you can sign up for [solidtime cloud](https://www.solidtime.io/)

## Local Development

The local development environment runs on [Laravel Sail](https://laravel.com/docs/sail) behind a Traefik reverse proxy (see `docker-compose.yml`). Copy `.env.example` to `.env` and start it with `./vendor/bin/sail up -d`. With the default `NGINX_HOST_NAME=solidtime.test` these services are available:

| Service | URL |
| --- | --- |
| solidtime | https://solidtime.test |
| Mailpit (emails) | https://mail.solidtime.test |
| RustFS S3 API (file storage) | https://storage.solidtime.test |
| RustFS admin console | https://storage-management.solidtime.test (login: `sail` / `password`) |
| Playwright UI | https://playwright.solidtime.test |

File storage uses [RustFS](https://rustfs.com), an S3-compatible object storage. The `rustfs-create-bucket` service creates the public `local` bucket on startup.

### Worktrees

`bin/worktree` creates git worktrees next to the main checkout, for example to work on several features or with several agents at the same time:

| Level | Command | Use for |
| --- | --- | --- |
| Normal | `bin/worktree create feature/email-rework` | Only the code |
| Light | `bin/worktree create feature/email-rework --light` | PHPUnit, PHPStan, Pint, ESLint, Vitest and builds. One idle container, own databases on the `pgsql_test` server of the main setup. |
| Full | `bin/worktree create feature/email-rework --full` | Everything including the website and e2e tests. A separate setup on `http://email-rework.solidtime.test`. |

This creates `../solidtime-email-rework`. In light and full worktrees the usual `./vendor/bin/sail` commands work. After a restart of Docker, start the containers again with `./vendor/bin/sail up -d` in the worktree; light worktrees also need `pgsql_test` and `gotenberg` of the main setup. Requires Docker Compose 2.33 or newer.

`bin/worktree upgrade`, `list` and `remove` manage existing worktrees, see `bin/worktree help` for all options. Always delete worktrees with `bin/worktree remove`, so that their containers, volumes and databases are deleted as well.

## Issues & Feature Requests

If you 
* find any **bugs in solidtime**, please feel free to [**open an issue**](https://github.com/solidtime-io/solidtime/issues/new) in this repository, with instructions on how to reproduce the bug. 
* have a **feature request**, please [**create a discussion**](https://github.com/solidtime-io/solidtime/discussions/new?category=feature-requests) in this repository.


> **Do not use AI-generated text in issues, discussions and PR descriptions.**
>
> We are human, so please write in natural language in your issues, discussions, and PR descriptions.
> Don't be a meatproxy. We will ban people who repeatedly violate this rule from further communication on our repositories.


## Contributing

Please open an issue or start a discussion and wait for approval before submitting a pull request. This does not apply to tiny fixes or changes however, please keep in mind that we might not merge PRs for various reasons. 

**If you submit an AI slop pull request (especially without following the proper procedure), you will be banned from future contributions to solidtime.**

To keep that manageable, pull requests from authors who are not vouched are closed automatically, unless they change 50 lines or fewer. To get vouched, open an issue or discussion first and explain how you intend to implement the change. Once we have agreed on the approach, we vouch for you. See [Vouched contributors](./CONTRIBUTING.md#vouched-contributors).

Please read the [CONTRIBUTING.md](./CONTRIBUTING.md) before sumbitting a Pull Request.

We do accept contributions in the [documentation repository](https://github.com/solidtime-io/docs) f.e. to add new self-hosting guides.

## Security

Looking to report a vulnerability? Please refer our [SECURITY.md](./SECURITY.md) file.

## License

This project is open-source and available under the GNU Affero General Public License v3.0 (AGPL v3). Please see the [license file](LICENSE.md) for more information.
