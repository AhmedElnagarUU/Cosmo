import emptyTestDatabase from '../api/tests/global-setup';

// The same start as the API tests. It refuses a database without "test" in its name.
await emptyTestDatabase();
