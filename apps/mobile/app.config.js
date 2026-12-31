// Isolated app configuration. No production integrations.
const isolatedProjectId = "34dd928a-c4df-4d01-ba47-e7614814b4ad";
module.exports = ({config}) => {
 const profile=process.env.EAS_BUILD_PROFILE;
 if ((profile && profile!=="app-review-isolated") || ((process.env.EAS_BUILD || profile) && (!isolatedProjectId || config.extra?.eas?.projectId!==isolatedProjectId))) throw Error("Isolated EAS project approval required");
 return config;
};
