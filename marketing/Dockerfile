# Built from the repository root (Coolify: base directory "/", Dockerfile "/marketing/Dockerfile"), because the
# site shares its analytics and consent code with the app, in lib/.
FROM node:26-alpine AS build
WORKDIR /site/marketing
COPY marketing/package.json marketing/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY lib /site/lib
COPY marketing ./
ARG NEXT_PUBLIC_PREVIEW_SITE
ARG APP_URL
# The day's count for /publithons/, from Crossref and Openscholar. When it cannot be had the build goes on with the
# snapshot in the repository, and the page says which day it was counted on. Coolify builds a commit once and keeps
# its image, so only a forced deploy (`force=true`) runs this again: the nightly job asks for one when the count has
# changed (.github/workflows/marketing-refresh.yml).
RUN node src/data/doi-activity.snapshot.mjs || echo "No new snapshot from Crossref: building with the one in the repository."
RUN npm run build

FROM caddy:2-alpine
COPY marketing/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /site/marketing/dist /srv
