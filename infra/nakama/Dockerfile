FROM oven/bun:1.4.5 AS module-build

WORKDIR /src
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY runtime.ts runtime.test.mjs tsconfig.json ./
RUN bun run test

FROM heroiclabs/nakama:3.32.1

COPY --from=module-build /src/build/index.js /nakama/data/modules/campus.js
