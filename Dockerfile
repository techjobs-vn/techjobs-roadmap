# Daily refresh job for techjobs.vn (scripts/refresh.ts). The website is not in this image.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json roles.json certifications.json ./
COPY scripts ./scripts
COPY taxonomy ./taxonomy
COPY topics ./topics
COPY roadmaps ./roadmaps
# The first run's last tiers: later runs read them from the bundle the site has.
COPY evidence ./evidence
COPY abroad ./abroad

# A broken roadmap stops the build here, not the job at night.
RUN node scripts/bundle.ts && node scripts/validate.ts && rm -r dist

CMD ["node", "scripts/refresh.ts", "--db", "/data/job-hub.db", "--out", "/data/roadmaps.json"]
