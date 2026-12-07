SHELL := /bin/bash

.PHONY: check install format-check lint typecheck test build plugin-test

check: format-check lint typecheck test build

install:
	pnpm install --frozen-lockfile

format-check:
	pnpm exec prettier --check .

lint:
	pnpm exec nx run-many -t lint

typecheck:
	pnpm exec nx run-many -t typecheck

test:
	pnpm exec nx run-many -t test

build:
	pnpm exec nx run-many -t build
