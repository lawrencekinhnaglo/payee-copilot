# Payee Copilot web app. Build with the contract address you deployed:
#   docker build --build-arg NEXT_PUBLIC_COPILOT_AEVUM=0x... --build-arg NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM=123 -t payee-copilot .
#   docker run --rm -p 3000:3000 payee-copilot
FROM node:22-bookworm-slim
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.8.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/aevum/package.json packages/aevum/package.json
COPY web/package.json web/package.json
COPY examples/package.json examples/package.json
RUN pnpm install --frozen-lockfile
COPY packages/aevum packages/aevum
COPY web web
ARG NEXT_PUBLIC_NETWORKS=aevum
ARG NEXT_PUBLIC_COPILOT_AEVUM=
ARG NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM=
ARG NEXT_PUBLIC_REPO_URL=
ENV NEXT_PUBLIC_NETWORKS=$NEXT_PUBLIC_NETWORKS \
    NEXT_PUBLIC_COPILOT_AEVUM=$NEXT_PUBLIC_COPILOT_AEVUM \
    NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM=$NEXT_PUBLIC_DEPLOY_BLOCK_AEVUM \
    NEXT_PUBLIC_REPO_URL=$NEXT_PUBLIC_REPO_URL
RUN pnpm --filter web build
EXPOSE 3000
ENV NODE_ENV=production
WORKDIR /app/web
CMD ["pnpm", "start"]
