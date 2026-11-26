# Email/password accounts with no SMTP dependency

Every self-hoster must be able to create accounts without configuring mail. Public signup is therefore disabled; the first **User** is created by a bootstrap command, later accounts are created by an **Administrator**, email confirmation is off, and there is no self-service password reset. Consequences: no email infrastructure is required, but password resets are manual and magic-link or OAuth login is deferred.
