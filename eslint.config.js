// The repository's lint command is `tsc --noEmit`. This flat config keeps
// `eslint` from failing when it is invoked directly after the Firebase
// security-rules plugin was removed with the rest of Firebase.
export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'dev-dist/**/*'],
  },
];
