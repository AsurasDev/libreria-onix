import { defineRailway, github, project, service } from "railway/iac";

export const partial = "akeneo-data-quality";

export default defineRailway(() => {
  const evaluator = service("Akeneo Data Quality", {
    source: github("AsurasDev/libreria-onix", {
      branch: "develop",
      rootDirectory: "/apps/pim",
    }),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "Dockerfile",
      watchPatterns: ["/apps/pim/**"],
    },
    start: "/usr/local/bin/akeneo-data-quality",
    deploy: {
      cronSchedule: "10 * * * *",
      restartPolicyType: "NEVER",
    },
    env: {
      APP_DATABASE_HOST: "${{Akeneo.APP_DATABASE_HOST}}",
      APP_DATABASE_PORT: "${{Akeneo.APP_DATABASE_PORT}}",
      APP_DATABASE_NAME: "${{Akeneo.APP_DATABASE_NAME}}",
      APP_DATABASE_USER: "${{Akeneo.APP_DATABASE_USER}}",
      APP_DATABASE_PASSWORD: "${{Akeneo.APP_DATABASE_PASSWORD}}",
      APP_INDEX_HOSTS: "${{Akeneo.APP_INDEX_HOSTS}}",
      APP_SECRET: "${{Akeneo.APP_SECRET}}",
      AKENEO_PIM_URL: "${{Akeneo.AKENEO_PIM_URL}}",
      FLAG_DATA_QUALITY_INSIGHTS_ENABLED: "1",
    },
  });

  return project("libreria-medusa", { resources: [evaluator] });
});
