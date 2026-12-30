const db = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { generateNextUserId, generateNextCategoryId, generateNextSongId, generateNextPlaylistId, generateNextPasswordResetId, generateNextNotificationId } = require('../utils/userIdHelper');

async function initDatabase() {
  console.log('🔄 กำลังเตรียมโครงสร้างฐานข้อมูล StudyMusic...');

  // 1. สร้างตารางทั้งหมด (รวมฟิลด์สถานะการอนุมัติ)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'uploader', 'user')) NOT NULL DEFAULT 'user',
      avatar TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      category_id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS songs (
      song_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      category_id TEXT,
      uploader_id TEXT,
      description TEXT,
      lyrics TEXT,
      audio_path TEXT NOT NULL,
      cover_path TEXT,
      play_count INTEGER DEFAULT 0,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at DATETIME,
      reject_reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE SET NULL,
      FOREIGN KEY (uploader_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS playlists (
      playlist_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlist_songs (
      playlist_id TEXT NOT NULL,
      song_id TEXT NOT NULL,
      added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (playlist_id, song_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists(playlist_id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS likes (
      user_id TEXT NOT NULL,
      song_id TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, song_id),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      song_id TEXT,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS song_audio (
      song_id TEXT PRIMARY KEY,
      data BLOB NOT NULL,
      mime TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      passwordreset_id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      otp TEXT NOT NULL,
      expires_at DATETIME NOT NULL,
      used INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ตรวจสอบ Auto-migration เผื่อกรณีฐานข้อมูลเดิมยังไม่มีคอลัมน์ status
  try {
    const tableInfo = await db.all(`PRAGMA table_info(songs)`);
    const columnNames = tableInfo.map(c => c.name);

    if (!columnNames.includes('status')) {
      await db.run(`ALTER TABLE songs ADD COLUMN status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL DEFAULT 'pending'`);
      console.log('➕ Migration: เพิ่มคอลัมน์ status ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('reviewed_by')) {
      await db.run(`ALTER TABLE songs ADD COLUMN reviewed_by INTEGER`);
      console.log('➕ Migration: เพิ่มคอลัมน์ reviewed_by ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('reviewed_at')) {
      await db.run(`ALTER TABLE songs ADD COLUMN reviewed_at DATETIME`);
      console.log('➕ Migration: เพิ่มคอลัมน์ reviewed_at ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('reject_reason')) {
      await db.run(`ALTER TABLE songs ADD COLUMN reject_reason TEXT`);
      console.log('➕ Migration: เพิ่มคอลัมน์ reject_reason ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('youtube_id')) {
      await db.run(`ALTER TABLE songs ADD COLUMN youtube_id TEXT`);
      console.log('➕ Migration: เพิ่มคอลัมน์ youtube_id ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('source_type')) {
      await db.run(`ALTER TABLE songs ADD COLUMN source_type TEXT DEFAULT 'file'`);
      console.log('➕ Migration: เพิ่มคอลัมน์ source_type ในตาราง songs สำเร็จ');
    }
    if (!columnNames.includes('language')) {
      await db.run(`ALTER TABLE songs ADD COLUMN language TEXT DEFAULT NULL`);
      console.log('➕ Migration: เพิ่มคอลัมน์ language ในตาราง songs สำเร็จ');
    }
  } catch (migErr) {
    console.warn('Migration note:', migErr.message);
  }

  // Migration: เปลี่ยน users.id (ตัวเลข) เป็น users.user_id (USER01, USER02, ...) พร้อมอัปเดต Foreign Keys
  try {
    const userTableInfo = await db.all(`PRAGMA table_info(users)`);
    const userCols = userTableInfo.map(c => c.name);
    if (userCols.includes('id') && !userCols.includes('user_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง users: เปลี่ยน id เป็น user_id (USER01, USER02, ...)');
      await db.exec(`
        PRAGMA foreign_keys = OFF;

        CREATE TABLE users_new (
          user_id TEXT PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          full_name TEXT NOT NULL,
          role TEXT CHECK(role IN ('admin', 'uploader', 'user')) NOT NULL DEFAULT 'user',
          avatar TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        INSERT INTO users_new (user_id, username, email, password_hash, full_name, role, avatar, created_at)
        SELECT
          CASE WHEN id < 10 THEN 'USER0' || id ELSE 'USER' || id END,
          username, email, password_hash, full_name, role, avatar, created_at
        FROM users;

        CREATE TABLE songs_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          category_id INTEGER,
          uploader_id TEXT,
          description TEXT,
          lyrics TEXT,
          audio_path TEXT NOT NULL,
          cover_path TEXT,
          play_count INTEGER DEFAULT 0,
          status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL DEFAULT 'pending',
          reviewed_by TEXT,
          reviewed_at DATETIME,
          reject_reason TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          youtube_id TEXT,
          source_type TEXT DEFAULT 'file',
          language TEXT DEFAULT NULL,
          FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
          FOREIGN KEY (uploader_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
        );

        INSERT INTO songs_new (
          id, title, artist, category_id, uploader_id, description, lyrics,
          audio_path, cover_path, play_count, status, reviewed_by, reviewed_at,
          reject_reason, created_at, youtube_id, source_type, language
        )
        SELECT
          id, title, artist, category_id,
          CASE WHEN uploader_id IS NOT NULL THEN (CASE WHEN uploader_id < 10 THEN 'USER0' || uploader_id ELSE 'USER' || uploader_id END) ELSE NULL END,
          description, lyrics, audio_path, cover_path, play_count, status,
          CASE WHEN reviewed_by IS NOT NULL THEN (CASE WHEN reviewed_by < 10 THEN 'USER0' || reviewed_by ELSE 'USER' || reviewed_by END) ELSE NULL END,
          reviewed_at, reject_reason, created_at, youtube_id, source_type, language
        FROM songs;

        CREATE TABLE playlists_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        INSERT INTO playlists_new (id, user_id, name, created_at)
        SELECT id, CASE WHEN user_id < 10 THEN 'USER0' || user_id ELSE 'USER' || user_id END, name, created_at
        FROM playlists;

        CREATE TABLE likes_new (
          user_id TEXT NOT NULL,
          song_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, song_id),
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
        );

        INSERT INTO likes_new (user_id, song_id, created_at)
        SELECT CASE WHEN user_id < 10 THEN 'USER0' || user_id ELSE 'USER' || user_id END, song_id, created_at
        FROM likes;

        CREATE TABLE notifications_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          song_id INTEGER,
          is_read INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
        );

        INSERT INTO notifications_new (id, user_id, title, message, song_id, is_read, created_at)
        SELECT id, CASE WHEN user_id < 10 THEN 'USER0' || user_id ELSE 'USER' || user_id END, title, message, song_id, is_read, created_at
        FROM notifications;

        DROP TABLE notifications;
        DROP TABLE likes;
        DROP TABLE playlists;
        DROP TABLE songs;
        DROP TABLE users;

        ALTER TABLE users_new RENAME TO users;
        ALTER TABLE songs_new RENAME TO songs;
        ALTER TABLE playlists_new RENAME TO playlists;
        ALTER TABLE likes_new RENAME TO likes;
        ALTER TABLE notifications_new RENAME TO notifications;

        PRAGMA foreign_keys = ON;
      `);
      console.log('✅ อัปเกรดตาราง users เป็น user_id (USER01, USER02, ...) สำเร็จ!');
    }
  } catch (userMigErr) {
    console.error('❌ Migration user_id error:', userMigErr.message);
  }

  // Migration: เปลี่ยน categories.id (ตัวเลข) เป็น categories.category_id (C001, C002, ...) พร้อมอัปเดต Foreign Key ใน songs
  try {
    const catTableInfo = await db.all(`PRAGMA table_info(categories)`);
    const catCols = catTableInfo.map(c => c.name);
    if (catCols.includes('id') && !catCols.includes('category_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง categories: เปลี่ยน id เป็น category_id (C001, C002, ...)');
      await db.exec(`
        PRAGMA foreign_keys = OFF;

        CREATE TABLE categories_new (
          category_id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE,
          description TEXT
        );

        INSERT INTO categories_new (category_id, name, description)
        SELECT
          CASE
            WHEN id < 10 THEN 'C00' || id
            WHEN id < 100 THEN 'C0' || id
            ELSE 'C' || id
          END,
          name, description
        FROM categories;

        CREATE TABLE songs_cat_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          category_id TEXT,
          uploader_id TEXT,
          description TEXT,
          lyrics TEXT,
          audio_path TEXT NOT NULL,
          cover_path TEXT,
          play_count INTEGER DEFAULT 0,
          status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL DEFAULT 'pending',
          reviewed_by TEXT,
          reviewed_at DATETIME,
          reject_reason TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          youtube_id TEXT,
          source_type TEXT DEFAULT 'file',
          language TEXT DEFAULT NULL,
          FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE SET NULL,
          FOREIGN KEY (uploader_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
        );

        INSERT INTO songs_cat_new (
          id, title, artist, category_id, uploader_id, description, lyrics,
          audio_path, cover_path, play_count, status, reviewed_by, reviewed_at,
          reject_reason, created_at, youtube_id, source_type, language
        )
        SELECT
          id, title, artist,
          CASE
            WHEN category_id IS NOT NULL THEN (
              CASE
                WHEN CAST(category_id AS INTEGER) < 10 THEN 'C00' || CAST(category_id AS INTEGER)
                WHEN CAST(category_id AS INTEGER) < 100 THEN 'C0' || CAST(category_id AS INTEGER)
                ELSE 'C' || CAST(category_id AS INTEGER)
              END
            )
            ELSE NULL
          END,
          uploader_id, description, lyrics, audio_path, cover_path, play_count,
          status, reviewed_by, reviewed_at, reject_reason, created_at,
          youtube_id, source_type, language
        FROM songs;

        DROP TABLE songs;
        DROP TABLE categories;

        ALTER TABLE categories_new RENAME TO categories;
        ALTER TABLE songs_cat_new RENAME TO songs;

        PRAGMA foreign_keys = ON;
      `);
      console.log('✅ อัปเกรดตาราง categories เป็น category_id (C001, C002, ...) สำเร็จ!');
    }
  } catch (catMigErr) {
    console.error('❌ Migration category_id error:', catMigErr.message);
  }

  // Migration: เปลี่ยน songs.id (ตัวเลข) เป็น songs.song_id (S001, S002, ...) พร้อมอัปเดต Foreign Keys
  try {
    const songTableInfo = await db.all(`PRAGMA table_info(songs)`);
    const songCols = songTableInfo.map(c => c.name);
    if (songCols.includes('id') && !songCols.includes('song_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง songs: เปลี่ยน id เป็น song_id (S001, S002, ...)');
      await db.exec(`
        PRAGMA foreign_keys = OFF;

        CREATE TABLE songs_id_new (
          song_id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          category_id TEXT,
          uploader_id TEXT,
          description TEXT,
          lyrics TEXT,
          audio_path TEXT NOT NULL,
          cover_path TEXT,
          play_count INTEGER DEFAULT 0,
          status TEXT CHECK(status IN ('pending', 'approved', 'rejected')) NOT NULL DEFAULT 'pending',
          reviewed_by TEXT,
          reviewed_at DATETIME,
          reject_reason TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          youtube_id TEXT,
          source_type TEXT DEFAULT 'file',
          language TEXT DEFAULT NULL,
          FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE SET NULL,
          FOREIGN KEY (uploader_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (reviewed_by) REFERENCES users(user_id) ON DELETE SET NULL
        );

        INSERT INTO songs_id_new (
          song_id, title, artist, category_id, uploader_id, description, lyrics,
          audio_path, cover_path, play_count, status, reviewed_by, reviewed_at,
          reject_reason, created_at, youtube_id, source_type, language
        )
        SELECT
          CASE
            WHEN id < 10 THEN 'S00' || id
            WHEN id < 100 THEN 'S0' || id
            ELSE 'S' || id
          END,
          title, artist, category_id, uploader_id, description, lyrics,
          audio_path, cover_path, play_count, status, reviewed_by, reviewed_at,
          reject_reason, created_at, youtube_id, source_type, language
        FROM songs;

        CREATE TABLE playlist_songs_new (
          playlist_id INTEGER NOT NULL,
          song_id TEXT NOT NULL,
          added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (playlist_id, song_id),
          FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO playlist_songs_new (playlist_id, song_id, added_at)
        SELECT
          playlist_id,
          CASE
            WHEN CAST(song_id AS INTEGER) < 10 THEN 'S00' || CAST(song_id AS INTEGER)
            WHEN CAST(song_id AS INTEGER) < 100 THEN 'S0' || CAST(song_id AS INTEGER)
            ELSE 'S' || CAST(song_id AS INTEGER)
          END,
          added_at
        FROM playlist_songs;

        CREATE TABLE likes_song_new (
          user_id TEXT NOT NULL,
          song_id TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (user_id, song_id),
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO likes_song_new (user_id, song_id, created_at)
        SELECT
          user_id,
          CASE
            WHEN CAST(song_id AS INTEGER) < 10 THEN 'S00' || CAST(song_id AS INTEGER)
            WHEN CAST(song_id AS INTEGER) < 100 THEN 'S0' || CAST(song_id AS INTEGER)
            ELSE 'S' || CAST(song_id AS INTEGER)
          END,
          created_at
        FROM likes;

        CREATE TABLE notifications_song_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          song_id TEXT,
          is_read INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO notifications_song_new (id, user_id, title, message, song_id, is_read, created_at)
        SELECT
          id, user_id, title, message,
          CASE
            WHEN song_id IS NOT NULL THEN (
              CASE
                WHEN CAST(song_id AS INTEGER) < 10 THEN 'S00' || CAST(song_id AS INTEGER)
                WHEN CAST(song_id AS INTEGER) < 100 THEN 'S0' || CAST(song_id AS INTEGER)
                ELSE 'S' || CAST(song_id AS INTEGER)
              END
            )
            ELSE NULL
          END,
          is_read, created_at
        FROM notifications;

        CREATE TABLE song_audio_new (
          song_id TEXT PRIMARY KEY,
          data BLOB NOT NULL,
          mime TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO song_audio_new (song_id, data, mime, created_at)
        SELECT
          CASE
            WHEN CAST(song_id AS INTEGER) < 10 THEN 'S00' || CAST(song_id AS INTEGER)
            WHEN CAST(song_id AS INTEGER) < 100 THEN 'S0' || CAST(song_id AS INTEGER)
            ELSE 'S' || CAST(song_id AS INTEGER)
          END,
          data, mime, created_at
        FROM song_audio;

        DROP TABLE song_audio;
        DROP TABLE notifications;
        DROP TABLE likes;
        DROP TABLE playlist_songs;
        DROP TABLE songs;

        ALTER TABLE songs_id_new RENAME TO songs;
        ALTER TABLE playlist_songs_new RENAME TO playlist_songs;
        ALTER TABLE likes_song_new RENAME TO likes;
        ALTER TABLE notifications_song_new RENAME TO notifications;
        ALTER TABLE song_audio_new RENAME TO song_audio;

        PRAGMA foreign_keys = ON;
      `);
      console.log('✅ อัปเกรดตาราง songs เป็น song_id (S001, S002, ...) สำเร็จ!');
    }
  } catch (songMigErr) {
    console.error('❌ Migration song_id error:', songMigErr.message);
  }

  // Migration: เปลี่ยน playlists.id (ตัวเลข) เป็น playlists.playlist_id (PL001, PL002, ...) พร้อมอัปเดต Foreign Key ใน playlist_songs
  try {
    const plTableInfo = await db.all(`PRAGMA table_info(playlists)`);
    const plCols = plTableInfo.map(c => c.name);
    if (plCols.includes('id') && !plCols.includes('playlist_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง playlists: เปลี่ยน id เป็น playlist_id (PL001, PL002, ...)');
      await db.exec(`
        PRAGMA foreign_keys = OFF;

        CREATE TABLE playlists_id_new (
          playlist_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        );

        INSERT INTO playlists_id_new (playlist_id, user_id, name, created_at)
        SELECT
          CASE
            WHEN id < 10 THEN 'PL00' || id
            WHEN id < 100 THEN 'PL0' || id
            ELSE 'PL' || id
          END,
          user_id, name, created_at
        FROM playlists;

        CREATE TABLE playlist_songs_pl_new (
          playlist_id TEXT NOT NULL,
          song_id TEXT NOT NULL,
          added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (playlist_id, song_id),
          FOREIGN KEY (playlist_id) REFERENCES playlists(playlist_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO playlist_songs_pl_new (playlist_id, song_id, added_at)
        SELECT
          CASE
            WHEN CAST(playlist_id AS INTEGER) < 10 THEN 'PL00' || CAST(playlist_id AS INTEGER)
            WHEN CAST(playlist_id AS INTEGER) < 100 THEN 'PL0' || CAST(playlist_id AS INTEGER)
            ELSE 'PL' || CAST(playlist_id AS INTEGER)
          END,
          song_id, added_at
        FROM playlist_songs;

        DROP TABLE playlist_songs;
        DROP TABLE playlists;

        ALTER TABLE playlists_id_new RENAME TO playlists;
        ALTER TABLE playlist_songs_pl_new RENAME TO playlist_songs;

        PRAGMA foreign_keys = ON;
      `);
      console.log('✅ อัปเกรดตาราง playlists เป็น playlist_id (PL001, PL002, ...) สำเร็จ!');
    }
  } catch (plMigErr) {
    console.error('❌ Migration playlist_id error:', plMigErr.message);
  }

  // Migration: เปลี่ยน password_resets.id (ตัวเลข) เป็น password_resets.passwordreset_id (PS001, PS002, ...)
  try {
    const prTableInfo = await db.all(`PRAGMA table_info(password_resets)`);
    const prCols = prTableInfo.map(c => c.name);
    if (prCols.includes('id') && !prCols.includes('passwordreset_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง password_resets: เปลี่ยน id เป็น passwordreset_id (PS001, PS002, ...)');
      await db.exec(`
        CREATE TABLE password_resets_new (
          passwordreset_id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          otp TEXT NOT NULL,
          expires_at DATETIME NOT NULL,
          used INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        INSERT INTO password_resets_new (passwordreset_id, email, otp, expires_at, used, created_at)
        SELECT
          CASE
            WHEN id < 10 THEN 'PS00' || id
            WHEN id < 100 THEN 'PS0' || id
            ELSE 'PS' || id
          END,
          email, otp, expires_at, used, created_at
        FROM password_resets;

        DROP TABLE password_resets;
        ALTER TABLE password_resets_new RENAME TO password_resets;
      `);
      console.log('✅ อัปเกรดตาราง password_resets เป็น passwordreset_id (PS001, PS002, ...) สำเร็จ!');
    }
  } catch (prMigErr) {
    console.error('❌ Migration passwordreset_id error:', prMigErr.message);
  }

  // Migration: เปลี่ยน notifications.id (ตัวเลข) เป็น notifications.notification_id (NT001, NT002, ...)
  try {
    const ntTableInfo = await db.all(`PRAGMA table_info(notifications)`);
    const ntCols = ntTableInfo.map(c => c.name);
    if (ntCols.includes('id') && !ntCols.includes('notification_id')) {
      console.log('🔄 กำลังอัปเกรดตาราง notifications: เปลี่ยน id เป็น notification_id (NT001, NT002, ...)');
      await db.exec(`
        PRAGMA foreign_keys = OFF;

        CREATE TABLE notifications_id_new (
          notification_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          song_id TEXT,
          is_read INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
          FOREIGN KEY (song_id) REFERENCES songs(song_id) ON DELETE CASCADE
        );

        INSERT INTO notifications_id_new (notification_id, user_id, title, message, song_id, is_read, created_at)
        SELECT
          CASE
            WHEN id < 10 THEN 'NT00' || id
            WHEN id < 100 THEN 'NT0' || id
            ELSE 'NT' || id
          END,
          user_id, title, message, song_id, is_read, created_at
        FROM notifications;

        DROP TABLE notifications;
        ALTER TABLE notifications_id_new RENAME TO notifications;

        PRAGMA foreign_keys = ON;
      `);
      console.log('✅ อัปเกรดตาราง notifications เป็น notification_id (NT001, NT002, ...) สำเร็จ!');
    }
  } catch (ntMigErr) {
    console.error('❌ Migration notification_id error:', ntMigErr.message);
  }

  console.log('✅ ตารางฐานข้อมูลพร้อมใช้งาน');

  // ซ่อมแซมรูปภาพปกที่เป็น Dead Links จาก Unsplash ให้อัปเดตเป็นภาพที่ใช้งานได้ถาวร
  try {
    await db.run(`
      UPDATE songs 
      SET cover_path = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80'
      WHERE cover_path LIKE '%photo-1507842229451-7f01be7f7b2a%'
    `);
    await db.run(`
      UPDATE songs 
      SET cover_path = 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=500&auto=format&fit=crop&q=80'
      WHERE cover_path LIKE '%photo-1520523839898-507127053c37%'
    `);
  } catch (repairErr) {
    console.warn('Image repair note:', repairErr.message);
  }

  // แต่งตั้งบัญชี Masz เป็น Admin และปรับให้เฉพาะ Masz เท่านั้นที่เป็น Admin เริ่มต้น
  try {
    const maszUser = await db.get(`SELECT user_id, role FROM users WHERE LOWER(username) = 'masz' ORDER BY created_at LIMIT 1`);
    if (maszUser) {
      if (maszUser.role !== 'admin') {
        await db.run(`UPDATE users SET role = 'admin' WHERE user_id = ?`, [maszUser.user_id]);
        console.log('👑 อัปเดตยศ Masz เป็น Admin เรียบร้อย');
      }
    } else {
      // สร้างบัญชี Masz ขึ้นเป็น Admin สูงสุด
      // รหัสผ่านมาจาก ADMIN_INITIAL_PASSWORD หรือสุ่มใหม่ ห้ามเขียนไว้ในโค้ด
      const envPassword = process.env.ADMIN_INITIAL_PASSWORD;
      const initialPassword = envPassword || crypto.randomBytes(12).toString('base64url');
      const maszPassword = await bcrypt.hash(initialPassword, 10);
      const maszUserId = await generateNextUserId(db);
      await db.run(`
        INSERT INTO users (user_id, username, email, password_hash, full_name, role, avatar)
        VALUES (?, ?, ?, ?, ?, 'admin', ?)
      `, [maszUserId, 'Masz', 'masz@orange.music', maszPassword, 'Masz', 'https://api.dicebear.com/7.x/bottts/svg?seed=MaszAdmin']);
      console.log(`👑 แต่งตั้งบัญชี Masz เป็น Admin เรียบร้อย (${maszUserId}, username: Masz)`);
      if (!envPassword) {
        console.log(`🔑 รหัสผ่านเริ่มต้นของ Masz (แสดงครั้งเดียว กรุณาเปลี่ยนทันที): ${initialPassword}`);
      }
    }

    // ปรับลดบทบาทบัญชีเดโม 'admin' เดิมให้เป็น 'user' ทั่วไป เพื่อให้เฉพาะ Masz เป็น Admin
    await db.run(`UPDATE users SET role = 'user' WHERE username = 'admin'`);
  } catch (maszErr) {
    console.warn('Masz admin setup note:', maszErr.message);
  }

  // ตรวจสอบว่ามีผู้ใช้แอดมินหรือยัง
  const existingAdmin = await db.get(`SELECT user_id FROM users WHERE role = 'admin' LIMIT 1`);
  if (!existingAdmin) {
    console.log('🌱 กำลังเริ่มต้น Seed ข้อมูลระบบ...');

    // 2. สร้าง User Seed (Admin, Uploader, User)
    const adminPassword = await bcrypt.hash('admin1234', 10);
    const uploaderPassword = await bcrypt.hash('uploader1234', 10);
    const userPassword = await bcrypt.hash('user1234', 10);

    const adminId = await generateNextUserId(db);
    await db.run(`
      INSERT INTO users (user_id, username, email, password_hash, full_name, role, avatar)
      VALUES (?, ?, ?, ?, ?, 'user', ?)
    `, [adminId, 'admin', 'admin@orange.music', adminPassword, 'ผู้ดูแลระบบ StudyMusic', 'https://api.dicebear.com/7.x/bottts/svg?seed=orangeAdmin']);
    const adminResult = { id: adminId };

    const uploaderId = await generateNextUserId(db);
    await db.run(`
      INSERT INTO users (user_id, username, email, password_hash, full_name, role, avatar)
      VALUES (?, ?, ?, ?, ?, 'uploader', ?)
    `, [uploaderId, 'uploader_som', 'uploader@orange.music', uploaderPassword, 'ส้มจี๊ด สตูดิโอ (ศิลปินอิสระ)', 'https://api.dicebear.com/7.x/bottts/svg?seed=orangeUploader']);
    const uploaderResult = { id: uploaderId };

    const studentId = await generateNextUserId(db);
    await db.run(`
      INSERT INTO users (user_id, username, email, password_hash, full_name, role, avatar)
      VALUES (?, ?, ?, ?, ?, 'user', ?)
    `, [studentId, 'student_som', 'student@orange.music', userPassword, 'น้องส้ม นิสิตจุฬาฯ', 'https://api.dicebear.com/7.x/bottts/svg?seed=orangeStudent']);
    const userResult = { id: studentId };

    // 3. สร้างหมวดหมู่ตัวอย่าง (รวมหมวดเพลงไทยและเพลงสากล)
    const categories = [
      { name: '🇹🇭 เพลงไทย (Thai Music)', description: 'รวมบทเพลงไทยคุณภาพ ทุกแนวเพลง โดนใจคนไทย ฟังสบายได้ตลอดวัน' },
      { name: '🌍 เพลงสากล (International)', description: 'เพลงสากลภาษาอังกฤษและต่างประเทศยอดนิยม ฟังสบาย เติมเต็มบรรยากาศอินเตอร์' },
      { name: 'เพลงสำหรับอ่านหนังสือ (Study & Focus)', description: 'ดนตรีโทนสบาย ผ่อนคลาย เพิ่มสมาธิในการอ่านหนังสือและทำงาน' },
      { name: 'อะคูสติก & โฟล์ก (Acoustic & Folk)', description: 'เสียงกีตาร์โปร่งนุ่มละมุน เมโลดี้อบอุ่นหัวใจ' },
      { name: 'ป๊อปฟังสบาย (Pop Chill)', description: 'เพลงป๊อปจังหวะกำลังดี สดชื่นเติมพลังระหว่างวัน' },
      { name: 'เปียโน & บรรเลง (Instrumental Piano)', description: 'เสียงเปียโนคลาสสิกและร่วมสมัย ช่วยปลอบประโลมจิตใจ' },
      { name: 'อินดี้ลอยละล่อง (Indie Lo-Fi)', description: 'บีต Lo-fi สไตล์อินดี้สำหรับช่วงเวลาพักผ่อนและช่วงดึก' },
      { name: 'พลังบวก & ไฟลุก (Rock & Energy)', description: 'จังหวะร็อกคึกคัก ปลุกพลังก่อนเข้าห้องสอบหรือทำกิจกรรม' }
    ];

    const categoryIds = [];
    for (const cat of categories) {
      const nextCatId = await generateNextCategoryId(db);
      await db.run(`INSERT INTO categories (category_id, name, description) VALUES (?, ?, ?)`, [nextCatId, cat.name, cat.description]);
      categoryIds.push(nextCatId);
    }

    // 4. สร้างตัวอย่างไฟล์เสียง minimal wav
    const audioDir = path.resolve(__dirname, '../../uploads/audio');
    const coversDir = path.resolve(__dirname, '../../uploads/covers');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
    if (!fs.existsSync(coversDir)) fs.mkdirSync(coversDir, { recursive: true });

    function generateBeepWav(filename, frequency = 440, durationSeconds = 5) {
      const filePath = path.join(audioDir, filename);
      if (fs.existsSync(filePath)) return;

      const sampleRate = 8000;
      const numSamples = sampleRate * durationSeconds;
      const buffer = Buffer.alloc(44 + numSamples);

      buffer.write('RIFF', 0);
      buffer.writeUInt32LE(36 + numSamples, 4);
      buffer.write('WAVE', 8);
      buffer.write('fmt ', 12);
      buffer.writeUInt32LE(16, 16);
      buffer.writeUInt16LE(1, 20);
      buffer.writeUInt16LE(1, 22);
      buffer.writeUInt32LE(sampleRate, 24);
      buffer.writeUInt32LE(sampleRate, 28);
      buffer.writeUInt16LE(1, 32);
      buffer.writeUInt16LE(8, 34);
      buffer.write('data', 36);
      buffer.writeUInt32LE(numSamples, 40);

      for (let i = 0; i < numSamples; i++) {
        const t = i / sampleRate;
        const sample = Math.sin(2 * Math.PI * frequency * t) * 0.4 + 
                       Math.sin(2 * Math.PI * (frequency * 1.5) * t) * 0.2;
        const byteVal = Math.floor((sample + 1) * 127.5);
        buffer.writeUInt8(byteVal, 44 + i);
      }

      fs.writeFileSync(filePath, buffer);
    }

    generateBeepWav('orange_acoustic.wav', 440, 8);
    generateBeepWav('orange_lofi.wav', 330, 8);
    generateBeepWav('orange_piano.wav', 523, 8);
    generateBeepWav('orange_pop.wav', 392, 8);
    generateBeepWav('orange_study.wav', 261, 8);
    generateBeepWav('orange_energy.wav', 587, 8);
    generateBeepWav('orange_demo_pending.wav', 490, 8);

    // 5. Seed เพลงตัวอย่าง ครบทั้ง 3 สถานะ (approved, pending, rejected)
    const sampleSongs = [
      {
        title: 'ส้มจี๊ดในใจเธอ',
        artist: 'ส้มจี๊ด & The Orange Band',
        category_id: categoryIds[2], // Pop Chill
        uploader_id: uploaderResult.id,
        description: 'เพลงป๊อปสดใส เมโลดี้ติดหู ถ่ายทอดความรู้สึกหวานอมเปรี้ยวเหมือนส้มสดใหม่ในฤดูร้อน',
        lyrics: `(Verse 1)\nมองดูท้องฟ้าสดใส แดดส่องประกายสีส้มงดงาม\nใจดวงนี้อยากจะถาม เธอคิดถึงกันบ้างหรือเปล่า\n\n(Chorus)\nส้มจี๊ดในใจเธอ สดใสเหมือนเสียงดนตรี\nทุกวินาทีที่มีเธออยู่ข้างกาย`,
        audio_path: '/uploads/audio/orange_pop.wav',
        cover_path: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500&auto=format&fit=crop&q=80',
        play_count: 142,
        status: 'approved',
        reviewed_by: adminResult.id,
        reviewed_at: new Date().toISOString(),
        reject_reason: null
      },
      {
        title: 'อ่านหนังสือยามบ่าย (Study Breeze)',
        artist: 'Lo-Fi Som Cafe',
        category_id: categoryIds[0], // Study & Focus
        uploader_id: uploaderResult.id,
        description: 'บีตผ่อนคลายเบาๆ เหมาะสำหรับเปิดคลอระหว่างอ่านหนังสือสอบหรือทำงานวิจัย',
        lyrics: `(Instrumental Track)\nดนตรีบรรเลงเพื่อเสริมสร้างสมาธิและความจำ`,
        audio_path: '/uploads/audio/orange_study.wav',
        cover_path: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80',
        play_count: 310,
        status: 'approved',
        reviewed_by: adminResult.id,
        reviewed_at: new Date().toISOString(),
        reject_reason: null
      },
      {
        title: 'แสงแดดยามเช้าและกีตาร์ตัวโปรด',
        artist: 'เอก อะคูสติก',
        category_id: categoryIds[1], // Acoustic & Folk
        uploader_id: uploaderResult.id,
        description: 'เสียงกีตาร์โปร่งใส เมโลดี้นุ่มละมุน ชวนให้ดื่มด่ำกับช่วงเวลาอันเงียบสงบในมหาวิทยาลัย',
        lyrics: `(Verse 1)\nสายลมพัดผ่านชายหน้าต่าง กลิ่นกาแฟกรุ่นยามเช้า\nหยิบกีตาร์ตัวเก่ามาบรรเลงเพลงที่เราเคยชอบฟัง`,
        audio_path: '/uploads/audio/orange_acoustic.wav',
        cover_path: 'https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=500&auto=format&fit=crop&q=80',
        play_count: 225,
        status: 'approved',
        reviewed_by: adminResult.id,
        reviewed_at: new Date().toISOString(),
        reject_reason: null
      },
      {
        title: 'เปียโนใต้ร่มไม้ (Piano under the Tree)',
        artist: 'อาจารย์เมธี คีตกานต์',
        category_id: categoryIds[3], // Instrumental Piano
        uploader_id: uploaderResult.id,
        description: 'ผลงานประพันธ์เปียโนคลาสสิกร่วมสมัย โดยคณาจารย์ภาควิชาดนตรีศึกษา',
        lyrics: `(ดนตรีบรรเลงเปียโนเดี่ยว)`,
        audio_path: '/uploads/audio/orange_piano.wav',
        cover_path: 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=500&auto=format&fit=crop&q=80',
        play_count: 180,
        status: 'approved',
        reviewed_by: adminResult.id,
        reviewed_at: new Date().toISOString(),
        reject_reason: null
      },
      {
        title: 'ไฟลุกก่อนสอบไฟนอล (Exam Motivation)',
        artist: 'The Finalists Band',
        category_id: categoryIds[5], // Rock & Energy
        uploader_id: uploaderResult.id,
        description: 'เพลงร็อกจังหวะเร็ว ปลุกใจให้สู้สุดความสามารถ เพิ่งส่งเข้ามาใหม่',
        lyrics: `(Chorus)\nลุยเข้าไป อย่าได้ถอย!\nคืนนี้หนังสือเป็นกอง แต่ใจเราเต็มร้อย!`,
        audio_path: '/uploads/audio/orange_energy.wav',
        cover_path: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=500&auto=format&fit=crop&q=80',
        play_count: 0,
        status: 'pending', // สถานะ: รออนุมัติ
        reviewed_by: null,
        reviewed_at: null,
        reject_reason: null
      },
      {
        title: 'ทำนองแห่งความฝันยามค่ำคืน',
        artist: 'Orange Dreamer',
        category_id: categoryIds[4], // Indie Lo-Fi
        uploader_id: uploaderResult.id,
        description: 'บีต Lo-Fi ส่งประกวดผลงานดนตรีนักศึกษา รอแอดมินตรวจสอบ',
        lyrics: `(ดนตรีบรรเลงผ่อนคลาย)`,
        audio_path: '/uploads/audio/orange_demo_pending.wav',
        cover_path: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80',
        play_count: 0,
        status: 'pending', // สถานะ: รออนุมัติ
        reviewed_by: null,
        reviewed_at: null,
        reject_reason: null
      },
      {
        title: 'ฝนพรำที่ป้ายรถเมล์หน้ามอ',
        artist: 'Midnight Orange',
        category_id: categoryIds[4], // Indie Lo-Fi
        uploader_id: uploaderResult.id,
        description: 'บทเพลงอินดี้ชวนเหงา มีสัญญาณเสียงแทรกช่วงท้าย',
        lyrics: `(Verse)\nหยดน้ำฝนไหลผ่านกระจก เสียงเพลงเบาๆ คลอในหูฟัง...`,
        audio_path: '/uploads/audio/orange_lofi.wav',
        cover_path: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=500&auto=format&fit=crop&q=80',
        play_count: 0,
        status: 'rejected', // สถานะ: ไม่อนุมัติ
        reviewed_by: adminResult.id,
        reviewed_at: new Date().toISOString(),
        reject_reason: 'พบเสียงรบกวน (Audio Noise/Clipping) ในช่วงนาทีสุดท้ายของเพลง กรุณา Export ไฟล์เสียงใหม่ที่มีคุณภาพคมชัด แล้วกดส่งตรวจอีกครั้ง'
      }
    ];

    const songIds = [];
    for (const song of sampleSongs) {
      const nextSongId = await generateNextSongId(db);
      await db.run(`
        INSERT INTO songs (song_id, title, artist, category_id, uploader_id, description, lyrics, audio_path, cover_path, play_count, status, reviewed_by, reviewed_at, reject_reason)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        nextSongId, song.title, song.artist, song.category_id, song.uploader_id, song.description,
        song.lyrics, song.audio_path, song.cover_path, song.play_count,
        song.status, song.reviewed_by, song.reviewed_at, song.reject_reason
      ]);
      songIds.push(nextSongId);
    }

    // 6. Seed Playlist สำหรับ user (เฉพาะเพลงที่ approved)
    const firstPlaylistId = await generateNextPlaylistId(db);
    await db.run(`
      INSERT INTO playlists (playlist_id, user_id, name)
      VALUES (?, ?, ?)
    `, [firstPlaylistId, userResult.id, 'เพลย์ลิสต์อ่านหนังสือเตรียมสอบ Midterm 🍊']);

    await db.run(`INSERT INTO playlist_songs (playlist_id, song_id) VALUES (?, ?)`, [firstPlaylistId, songIds[1]]);
    await db.run(`INSERT INTO playlist_songs (playlist_id, song_id) VALUES (?, ?)`, [firstPlaylistId, songIds[3]]);

    // 7. Seed Like เพลงสำหรับ user
    await db.run(`INSERT INTO likes (user_id, song_id) VALUES (?, ?)`, [userResult.id, songIds[0]]);
    await db.run(`INSERT INTO likes (user_id, song_id) VALUES (?, ?)`, [userResult.id, songIds[1]]);

    // 8. Seed Notification แจ้งเตือนผู้อัปโหลด
    const notifId1 = await generateNextNotificationId(db);
    await db.run(`
      INSERT INTO notifications (notification_id, user_id, title, message, song_id, is_read)
      VALUES (?, ?, ?, ?, ?, 0)
    `, [
      notifId1,
      uploaderResult.id,
      'ผลการตรวจสอบเพลง: ฝนพรำที่ป้ายรถเมล์หน้ามอ',
      'เพลงของคุณไม่ผ่านการอนุมัติเนื่องจาก: พบเสียงรบกวน (Audio Noise/Clipping) ในช่วงนาทีสุดท้ายของเพลง คุณสามารถแก้ไขแล้วส่งตรวจอีกครั้งได้',
      songIds[6]
    ]);

    const notifId2 = await generateNextNotificationId(db);
    await db.run(`
      INSERT INTO notifications (notification_id, user_id, title, message, song_id, is_read)
      VALUES (?, ?, ?, ?, ?, 1)
    `, [
      notifId2,
      uploaderResult.id,
      'ยินดีด้วย! เพลงของคุณได้รับการอนุมัติแล้ว',
      'บทเพลง "ส้มจี๊ดในใจเธอ" ผ่านการตรวจสอบจากแอดมินและเผยแพร่สู่ผู้ฟังเรียบร้อยแล้ว',
      songIds[0]
    ]);

    console.log('🎉 Seed ข้อมูลระบบสำเร็จเรียบร้อย พร้อมเพลงทั้ง 3 สถานะ (approved, pending, rejected)!');
  } else {
    // กรณีมีข้อมูลเดิมอยู่แล้ว เพลงที่มีอยู่แล้วหากยังไม่มีสถานะให้เป็น approved ตามค่าเริ่มต้น (ไม่แตะต้องเพลงที่แอดมินอนุมัติหรือปฏิเสธไปแล้ว)
    try {
      await db.run(`UPDATE songs SET status = 'approved' WHERE status IS NULL OR status = ''`);

      // ตรวจสอบและเพิ่มหมวดหมู่ เพลงไทย และ เพลงสากล หากยังไม่มีในฐานข้อมูล
      const langCategories = [
        { name: '🇹🇭 เพลงไทย (Thai Music)', description: 'รวมบทเพลงไทยคุณภาพ ทุกแนวเพลง โดนใจคนไทย ฟังสบายได้ตลอดวัน' },
        { name: '🌍 เพลงสากล (International)', description: 'เพลงสากลภาษาอังกฤษและต่างประเทศยอดนิยม ฟังสบาย เติมเต็มบรรยากาศอินเตอร์' }
      ];
      for (const cat of langCategories) {
        const exists = await db.get(`SELECT category_id FROM categories WHERE name = ? OR name LIKE ?`, [cat.name, `%${cat.name.includes('เพลงไทย') ? 'เพลงไทย' : 'เพลงสากล'}%`]);
        if (!exists) {
          const nextCatId = await generateNextCategoryId(db);
          await db.run(`INSERT INTO categories (category_id, name, description) VALUES (?, ?, ?)`, [nextCatId, cat.name, cat.description]);
          console.log(`✅ เพิ่มหมวดหมู่ใหม่: ${cat.name} (${nextCatId})`);
        }
      }
    } catch (e) {
      console.warn('Sync status note:', e.message);
    }
  }
}

module.exports = { initDatabase };
