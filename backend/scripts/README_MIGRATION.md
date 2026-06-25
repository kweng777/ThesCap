# Password Migration Guide

This guide explains how to migrate existing plain text passwords to hashed passwords using bcrypt.

## Overview

The system has been updated to use bcrypt for secure password hashing. All new passwords (created by admins or updated by users) are automatically hashed. However, existing plain text passwords in the database need to be migrated.

## Migration Script

The migration script (`migratePasswords.js`) will:
1. Find all users in the database
2. Check if their password is already hashed
3. Hash any plain text passwords
4. Update the database with hashed passwords
5. Provide a summary of the migration

## Running the Migration

### Option 1: Using npm script (Recommended)
```bash
cd backend
npm run migrate-passwords
```

### Option 2: Direct node command
```bash
cd backend
node scripts/migratePasswords.js
```

## What to Expect

The script will:
- ✅ Show progress for each user
- ✅ Skip passwords that are already hashed
- ✅ Display a summary at the end showing:
  - Number of passwords migrated
  - Number already hashed
  - Any errors encountered

## Example Output

```
🔄 Starting password migration...

📊 Found 7 users in database.

✅ User student1 (student) - Password already hashed
✅ Migrated password for user: student2 (student) - John Doe
✅ Migrated password for user: faculty1 (faculty) - Jane Smith
...

==================================================
📈 Migration Summary:
   ✅ Migrated: 4 passwords
   ℹ️  Already hashed: 3 passwords
   ❌ Errors: 0 passwords
==================================================

✅ Password migration completed successfully!
```

## Important Notes

1. **Backup First**: Always backup your database before running migrations
2. **One-Time Run**: The script is safe to run multiple times (it skips already-hashed passwords)
3. **No Downtime**: The migration can be run while the application is running
4. **Auto-Migration**: The login system will automatically hash plain text passwords on first login (as a fallback)

## Security Features

After migration:
- ✅ All passwords are hashed using bcrypt (10 salt rounds)
- ✅ Login verification uses `bcrypt.compare()` for secure password checking
- ✅ New passwords (admin-created or user-updated) are automatically hashed
- ✅ Plain text passwords are never stored

## Troubleshooting

If you encounter errors:
1. Check database connection settings in `.env`
2. Ensure `bcryptjs` is installed: `npm install bcryptjs`
3. Verify database user has UPDATE permissions on the `users` table
4. Check the error messages in the console output


