# syntax=docker/dockerfile:1.29.0

FROM ghcr.io/pnpm/pnpm:12.30.1 AS base

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Keep installed files in the image. The default `globalVirtualStoreDir` is inside
# the cache mount, which is absent from the final image.
ENV PNPM_CONFIG_GLOBAL_VIRTUAL_STORE_DIR=$PNPM_HOME/links

RUN --mount=type=cache,id=pnpm,target=$PNPM_HOME/store \
    pnpm install --frozen-lockfile

COPY . .

FROM base AS web

EXPOSE 5173

CMD ["pnpm", "run", "dev", "--strictPort"]

FROM base AS migrate

CMD ["pnpm", "run", "db:migrate"]

FROM base AS studio

EXPOSE 4983

CMD ["pnpm", "run", "db:studio"]
