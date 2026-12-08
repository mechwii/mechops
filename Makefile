BASE_PATH ?= /mechops

.PHONY: dev build check content links relay-test

dev:
	npm run dev

build:
	npm run build

content:
	node scripts/check-content.mjs

links: build
	BASE_PATH=$(BASE_PATH) node scripts/check-links.mjs dist

check: content
	npm run check
	$(MAKE) links

relay-test:
	cd workspace/relay && python -m pytest -q
