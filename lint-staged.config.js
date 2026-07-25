export default {
  '*.{js,ts,vue}': ['oxlint --fix --config .oxlintrc.jsonc', 'oxfmt'],
  // This repo is ~100 markdown files out of 142 (rules + generated AGENTS.md),
  // so omitting md here meant pre-commit could never catch a formatting drift
  // in the content that makes up most of the repo. CI's repo-wide format:check
  // then failed on push instead.
  '*.{md,json,jsonc}': ['oxfmt'],
};
