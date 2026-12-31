# Multi-stage Docker build for the 21.gifts app (Next.js standalone output).
#
# Build:
#   docker build -t 21gifts/app:dev .
#
# Run:
#   docker run -p 3000:3000 -e NEXT_PUBLIC_API_URL=https://api.21.gifts 21gifts/app:dev
#
# One image per environment: each environment builds its own image, because the
# Breez API key (NEXT_PUBLIC_BREEZ_API_KEY) and the build id
# (NEXT_PUBLIC_BUILD_ID) are baked in at `next build`; an image built for one
# environment is not deployed to another. NEXT_PUBLIC_APP_VERSION is baked in
# at `next build` too (from APP_VERSION, below). NEXT_PUBLIC_API_URL and the
# optional entrypoint.sh variables are runtime placeholders: `next build`
# inlines NEXT_PUBLIC_* values into the emitted bundles, so the image is built
# with literal placeholders (__NEXT_PUBLIC_API_URL__) and entrypoint.sh
# substitutes the real runtime values at container start.
#
# APP_VERSION is a Docker build-arg (default `dev`), baked into
# NEXT_PUBLIC_APP_VERSION at `next build` and shown as Version in the
# signed-in Menu. The production build passes the commit SHA. It is not an
# entrypoint.sh placeholder and is not substituted at container start.
#
# NEXT_PUBLIC_BUILD_ID is a build-arg (default `dev`), passed by the production
# build as the commit SHA and baked at `next build`. The app sends it as
# `X-App-Build` on passkey begin and finish so the api can refuse an outdated
# tab. Not an entrypoint.sh placeholder.
#
# NEXT_PUBLIC_BREEZ_API_KEY is a second build-arg (no default), passed by the
# production build and baked at `next build`.
# It is not an entrypoint.sh placeholder; an unset or empty value still builds
# (the in-app wallet is then off). The production build stops without it.
#
# Current NEXT_PUBLIC_* variables:
#   NEXT_PUBLIC_API_URL — upstream 21.gifts api (browser talks same-origin)
#                         DEV: https://dev-api.21.gifts / PRD: https://api.21.gifts
#   NEXT_PUBLIC_APP_VERSION — version shown in the Menu (from ARG APP_VERSION), or `dev`
#   NEXT_PUBLIC_BUILD_ID — deployed commit of this image (from ARG NEXT_PUBLIC_BUILD_ID), or `dev`
#   NEXT_PUBLIC_BREEZ_API_KEY — Breez SDK key, a build-arg baked at `next build`
#                               (per environment); empty when unset
#   NEXT_PUBLIC_PLATFORM_USERNAME — username of the 21.gifts platform account; the landing
#                         page shows its wallet address for donations to the project.
#                         Optional placeholder: empty or unset hides that address.
#   NEXT_PUBLIC_SENTRY_DSN — error-reporting DSN. Optional placeholder: empty or unset
#                         turns error reporting off.
#   NEXT_PUBLIC_SENTRY_ENVIRONMENT — error-reporting environment name (e.g. staging).
#                         Optional placeholder: empty or unset uses the SDK default.
#   NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE — share (0 to 1) of browser traces sent while
#                         error reporting is on. Optional placeholder: empty, unset, or
#                         invalid uses 0.1.
#
# Runtime variable without a placeholder, read on every request:
#   API_INTERNAL_URL — optional base URL of the api inside the deployment's own network;
#                         the proxy then passes the client's address on (CONTRIBUTING.md, Docker).
#
# entrypoint.sh refuses to start when a placeholder's variable is unset or
# empty, except for the optional ones above, which it substitutes with an
# empty string.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_API_URL=__NEXT_PUBLIC_API_URL__
ARG APP_VERSION=dev
ENV NEXT_PUBLIC_APP_VERSION=$APP_VERSION
ARG NEXT_PUBLIC_BUILD_ID=dev
ENV NEXT_PUBLIC_BUILD_ID=$NEXT_PUBLIC_BUILD_ID
ARG NEXT_PUBLIC_BREEZ_API_KEY
ENV NEXT_PUBLIC_BREEZ_API_KEY=$NEXT_PUBLIC_BREEZ_API_KEY
ENV NEXT_PUBLIC_PLATFORM_USERNAME=__NEXT_PUBLIC_PLATFORM_USERNAME__
ENV NEXT_PUBLIC_SENTRY_DSN=__NEXT_PUBLIC_SENTRY_DSN__
ENV NEXT_PUBLIC_SENTRY_ENVIRONMENT=__NEXT_PUBLIC_SENTRY_ENVIRONMENT__
ENV NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE=__NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE__
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Owned by the app user: entrypoint.sh rewrites these files in place at start.
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/docs ./docs
COPY --from=build --chown=app:app /app/scripts/screen-variants.mjs ./scripts/screen-variants.mjs
COPY --chmod=0755 entrypoint.sh /app/entrypoint.sh

# Own the working dir itself, not just its contents. entrypoint.sh rewrites
# placeholders in place with `sed -i`, which writes a temp file into the
# target's directory and renames it over the file — that needs write on the
# /app directory, not merely on the file. WORKDIR created /app as root:root and
# the COPY --chown lines above only touched the copied content, so without this
# the `app` user cannot rewrite files sitting directly in /app (e.g. server.js).
RUN chown app:app /app

USER app
EXPOSE ${PORT}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:${PORT}/healthz || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["node", "server.js"]
