# Corps Analytics

Corps Analytics is a web-based application to display historical data and predict future trends about churches. Visualisations display information about finances, programme and 
attendance metrics of each church.

# Data
This repository does not contain any data to protect the privacy of The Salvation Army.

The backend handles and parses various CSV files provided by The Salvation Army to respond to API requests with the corresponding data.

# Technologies Used

| Tool                  | Purpose                                                                 |
|-----------------------|-------------------------------------------------------------------------|
| React                 | Frontend library for building user interfaces with reusable components. |
| D3                    | JavaScript library for creating dynamic, interactive data visualisations. |
| Node.js               | JavaScript runtime for executing backend server code.                   |
| Vitest                | Testing framework for writing and running unit and integration tests.   |
| Express               | Web framework for building RESTful APIs and handling HTTP requests.     |
| Vite                  | Frontend build tool for fast development and optimized production builds. |
| CSV Parser            | Parses CSV files to extract and process data for backend use.           |

# Command Reference

To run the Corps Analytics tool, you need the following pre-requisites installed on your machine:

| Pre-requisite | Version |
| ------ | ------ |
| Node.js | ^26.0.0 |
| Node Package Manager (npm) | ^11.0.0 |

To run the tool with [Docker](#docker), you need:

| Pre-requisite | Version |
| ------ | ------ |
| Docker | ^24.0.0 |
| Docker Compose | ^2.0.0 |
| [just](https://github.com/casey/just) | any (optional, for the `just` command shortcuts) |

## Backend
### Setup
In order to setup the backend, you need to create a `.env` file to store your environment variables.

1. Make a copy of [`backend/example.env`](backend/example.env).
1. Complete the fields with the following description:

    | Environment Variable | Description |
    | ------ | ------ |
    | PORT | The desired port number of the backend server. For development, this must match the SERVER_URL in the frontend environment variables. |
    | DATA_FOLDER | The path to the folder which contains the CSV data files which are not included in this repository for security reasons. |
    | STATIC_FOLDER | Optional. The path to a built frontend (`frontend/dist`) for the backend to serve. Leave unset in development, where the frontend's dev server serves it. |
    | AUTH_PROVIDER | How API requests are authenticated: `easy-auth` behind Azure Easy Auth, or `none` to treat every request as one local user. Use `none` in development. The server refuses to start without it. |
    | ENVIRONMENT_LABEL | Optional. Names a non-production environment, such as `Test`, which the frontend shows so nobody mistakes it for the live one. Leave unset in production. |

### Running
To run the backend: 

1. In the repository root, run `npm i`. The backend and frontend are npm workspaces sharing one install.
1. Open your terminal to the `backend` folder.
1. Run `npm run dev` for development or `npm start` for production.

### Testing
To run [Vitest](https://vitest.dev/) unit tests for the backend: 

1. In the repository root, run `npm i`.
1. Open your terminal to the `backend` folder.
1. Run `npm run test`

### Linting
The backend is TypeScript, run directly by Node with no build step. Linting type-checks the source and tests with the TypeScript compiler in strict mode.

1. Open your terminal to the `backend` folder.
1. Run `npm run lint`

## Frontend
### Setup
In order to setup the frontend, you need to create a `.env` file to store your environment variables.

1. Make a copy of [`frontend/example.env`](frontend/example.env).
1. Complete the fields with the following description:

    | Environment Variable | Description |
    | ------ | ------ |
    | SERVER_URL | The URL of the local backend server, including the port number from the backend environment variables. The development server proxies `/api` requests to it. |

### Running
To run the frontend:

1. In the repository root, run `npm i`.
1. Open your terminal to the `frontend` folder.
1. Run `npm run dev` for development.

### Linting
The frontend has support for linting.

1. Open your terminal to the `frontend` folder.
1. Run `npm run lint`

## Pre-commit hooks
[pre-commit](https://pre-commit.com/) runs `npm run lint` for the backend or frontend whenever a commit changes files in that folder.

1. Install pre-commit, for example with `brew install pre-commit`.
1. In the repository root, run `pre-commit install`.

## Docker
The tool can instead be run as a single Docker container via Docker Compose, without installing Node.js locally. The backend serves both the API and the built frontend.

### Setup
1. In the repository root, create a `.env` file (see [`.env.example`](.env.example)):

    | Environment Variable | Description |
    | ------ | ------ |
    | HOST_DATA_FOLDER | Path on your machine to the folder containing the CSV data files |

    This `.env` is read by Docker Compose only, to mount your data folder into the container — it is separate from `backend/.env` and `frontend/.env`, which configure the apps themselves when run outside Docker.

### Running
1. Run `just stack-up`.
1. The tool is served at http://localhost:8080, with the API under http://localhost:8080/api.
1. Run `just stack-down` to stop and remove the container.

### Published image
GitHub Actions builds the image on every pull request, and on every push to `main` publishes it to `ghcr.io/slazengerv100/corps-visualisation-tool`, tagged with the full commit SHA. There is no `latest` tag.

## Deployment
The published image runs on Azure Container Apps, reading its CSV data from an Azure Files share. See [`infra/README.md`](infra/README.md) for the Terraform that provisions it and how to deploy.