# Multi-stage Dockerfile for cost-predict
FROM node:22-alpine AS test
WORKDIR /app
COPY package.json tsconfig.json ./
COPY src ./src
COPY fixtures ./fixtures
COPY tests ./tests
RUN npm test

FROM node:22-alpine AS runtime
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=test /app/package.json /app/tsconfig.json ./
COPY --from=test /app/src ./src
COPY --from=test /app/fixtures ./fixtures
USER app
ENTRYPOINT ["node", "/app/src/cli.ts"]
CMD ["/app/fixtures/sample-plan-create.json"]
