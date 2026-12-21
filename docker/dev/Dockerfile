FROM node:26-alpine

WORKDIR /app

RUN npm install -g pnpm@10.11.1

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

EXPOSE 5173

CMD ["pnpm", "run", "dev", "--", "--host"]
