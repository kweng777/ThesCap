// scripts/migratePasswords.js
// Migration script to migrate passwords to hash_password and plaintext_password columns
import db from "../db.js";
import { hashPassword, isHashed } from "../utils/passwordUtils.js";
import dotenv from "dotenv";

dotenv.config();

async function migratePasswords() {
  try {
    console.log("🔄 Starting password migration to hash_password and plaintext_password columns...\n");

    // Get all users - check both old password column and new columns
    const [users] = await db.query(`
      SELECT userId, username, password, hash_password, plaintext_password, role, firstName, lastName 
      FROM users
    `);

    if (users.length === 0) {
      console.log("ℹ️  No users found in database.");
      return;
    }

    console.log(`📊 Found ${users.length} users in database.\n`);

    let migratedCount = 0;
    let alreadyMigratedCount = 0;
    let errorCount = 0;

    for (const user of users) {
      try {
        // Check if already migrated (has hash_password and plaintext_password)
        if (user.hash_password && user.plaintext_password) {
          console.log(`✅ User ${user.username} (${user.role}) - Already migrated`);
          alreadyMigratedCount++;
          continue;
        }

        // Get the password from old column or new columns
        let plaintextPassword = user.plaintext_password || user.password || '';
        let hashedPassword = user.hash_password || '';

        // If we have plaintext but no hash, hash it
        if (plaintextPassword && !hashedPassword) {
          if (isHashed(plaintextPassword)) {
            // Password is already hashed, use it as hash and set plaintext to empty or keep original
            hashedPassword = plaintextPassword;
            // If we have the old password column with plain text, use that
            if (user.password && !isHashed(user.password)) {
              plaintextPassword = user.password;
            } else {
              // Can't recover plain text from hash, leave empty
              plaintextPassword = '';
              console.log(`⚠️  User ${user.username} - Password is hashed, cannot recover plain text`);
            }
          } else {
            // Plain text password, hash it
            hashedPassword = await hashPassword(plaintextPassword);
          }
        } else if (user.password && !plaintextPassword && !hashedPassword) {
          // Old password column exists, migrate it
          if (isHashed(user.password)) {
            hashedPassword = user.password;
            plaintextPassword = ''; // Can't recover plain text
            console.log(`⚠️  User ${user.username} - Password is hashed, cannot recover plain text`);
          } else {
            plaintextPassword = user.password;
            hashedPassword = await hashPassword(user.password);
          }
        }

        // Update both columns
        await db.query(
          "UPDATE users SET plaintext_password = ?, hash_password = ? WHERE userId = ?", 
          [plaintextPassword, hashedPassword, user.userId]
        );

        console.log(`✅ Migrated password for user: ${user.username} (${user.role}) - ${user.firstName} ${user.lastName}`);
        migratedCount++;
      } catch (error) {
        console.error(`❌ Error migrating password for user ${user.username}:`, error.message);
        errorCount++;
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("📈 Migration Summary:");
    console.log(`   ✅ Migrated: ${migratedCount} passwords`);
    console.log(`   ℹ️  Already migrated: ${alreadyMigratedCount} passwords`);
    console.log(`   ❌ Errors: ${errorCount} passwords`);
    console.log("=".repeat(50) + "\n");

    if (migratedCount > 0) {
      console.log("✅ Password migration completed successfully!");
    } else {
      console.log("ℹ️  No passwords needed migration (all already migrated).");
    }

    process.exit(0);
  } catch (error) {
    console.error("❌ Fatal error during migration:", error);
    process.exit(1);
  }
}

// Run migration
migratePasswords();

