FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node src/ ./src/
COPY --chown=node:node public/ ./public/
COPY --chown=node:node fixtures/classroom-question.wav ./fixtures/
COPY --chown=node:node fixtures/family-preview/ ./fixtures/family-preview/
RUN mkdir artifacts data && chown node:node artifacts data
USER node
EXPOSE 3000
CMD ["npm", "start"]
