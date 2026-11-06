FROM mcr.microsoft.com/playwright:v1.56.1-noble
WORKDIR /runner
COPY synthetic/package.json synthetic/package-lock.json ./
RUN npm ci --ignore-scripts
COPY synthetic/runner.mjs ./
ENV PORT=9100
EXPOSE 9100
CMD ["node","runner.mjs"]
