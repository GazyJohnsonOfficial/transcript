#!/bin/bash
set -e
pnpm install --frozen-lockfile
LOCAL_DB_PATH="$(pwd)/.local-storage/ttu-transcripts.sqlite" NODE_ENV=development pnpm --filter @workspace/db run push
