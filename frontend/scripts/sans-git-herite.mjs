// À importer (pour son seul effet) par un test qui crée des dépôts git jetables : retire les GIT_* hérités d'un hook ou d'un
// `rebase --exec` ; GIT_DIR y désigne le vrai dépôt et l'emporte sur `cwd`. Garde : sans-git-herite.test.mjs.
for (const cle of Object.keys(process.env)) if (cle.startsWith('GIT_')) delete process.env[cle];
