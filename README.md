# NexusFlow

An interactive knowledge-graph web app. You explore a canvas of connected nodes, unlock and track them, and use an AI agent (OpenAI) to generate new graphs. Users sign in, and graphs are stored in PostgreSQL.

## Tech stack

React, Vite, Tailwind CSS, Node.js, Express, PostgreSQL, OpenAI API

## Getting started

```bash
npm install
cp .env.example .env
```

> **Add your own keys:** open `.env` and replace the placeholders with your own PostgreSQL connection string (`DATABASE_URL`) and OpenAI API key (`OPENAI_API_KEY`). No real keys are included in this repository.

Then run:

```bash
npm run dev
```

This starts the API and the web app together.

## Project structure

```
src/graph/   React components, canvas drawing and graph hooks
server/      Express API, auth, PostgreSQL access and the AI graph agent
```
