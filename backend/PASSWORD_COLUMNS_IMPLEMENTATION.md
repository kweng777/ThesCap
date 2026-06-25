# Password Columns Implementation Guide

## Overview

The system now uses two password columns:
- **`plaintext_password`** - Stores the plain text password (visible in "My Profile" pages)
- **`hash_password`** - Stores the bcrypt hashed password (used for login verification)

## Database Schema

The `users` table now has:
- `plaintext_password` VARCHAR(255) - Plain text password
- `hash_password` VARCHAR(255) - Bcrypt hashed password

## Implementation Details

### Backend Changes

#### 1. Login (`controllers/authLogin.js`)
- ✅ Uses `hash_password` column for password verification
- ✅ Falls back to old `password` column for migration compatibility
- ✅ Uses `bcrypt.compare()` for secure verification

#### 2. Signup (`controllers/authSignup.js`)
- ✅ Stores plain text in `plaintext_password`
- ✅ Stores hashed version in `hash_password`

#### 3. Add User (`controllers/userController.js`)
- ✅ Admin-created accounts store both columns
- ✅ Auto-generated passwords are hashed before storing

#### 4. Change Password (`controllers/userController.js`)
- ✅ Stores plain text in `plaintext_password`
- ✅ Stores hashed version in `hash_password`

#### 5. Update Profile (`controllers/userController.js`)
- ✅ If password is provided, stores both columns
- ✅ If password unchanged, keeps existing values

#### 6. Get All Users (`controllers/userController.js`)
- ✅ Returns `hash_password` as `password` field
- ✅ Used by admin "Manage Users" page
- ✅ Admin sees only hashed passwords

#### 7. Get User Profile (`controllers/userController.js`) - NEW
- ✅ Returns `plaintext_password` as `password` field
- ✅ Used by "My Profile" pages
- ✅ Users see their plain text password

### Frontend Changes

#### Profile Pages (Student, Faculty, Encoder, Admin)
- ✅ Use `getUserProfile(userId)` API endpoint
- ✅ Display `plaintext_password` in password field
- ✅ When saving, password is sent to backend
- ✅ Backend stores both plain text and hash

#### Admin Manage Users
- ✅ Uses `getAllUsers()` API endpoint
- ✅ Displays `hash_password` (not plain text)
- ✅ Admin can toggle visibility to see hash

### API Endpoints

- `GET /api/users` - Returns all users with `hash_password` (for admin)
- `GET /api/users/:id/profile` - Returns user with `plaintext_password` (for profile pages)
- `POST /api/auth/signup` - Stores both columns
- `PUT /api/users/:id` - Updates both columns if password changed
- `PUT /api/users/:id/password` - Updates both columns

## Migration

### Running the Migration

To migrate existing passwords to the new column structure:

```bash
cd backend
npm run migrate-passwords
```

The migration script will:
1. Check for existing `hash_password` and `plaintext_password` columns
2. Migrate from old `password` column if needed
3. Hash plain text passwords
4. Store in both new columns

## Security Notes

⚠️ **Important**: 
- Plain text passwords are stored for user convenience (visible in profile)
- Login always uses `hash_password` for verification
- Admin cannot see plain text passwords (only hashes)
- Passwords are hashed using bcrypt (10 salt rounds)

## Testing Checklist

- [ ] Login with existing users works
- [ ] "My Profile" shows plain text password
- [ ] Changing password updates both columns
- [ ] Admin "Manage Users" shows only hash
- [ ] New account creation stores both columns
- [ ] Migration script runs successfully


