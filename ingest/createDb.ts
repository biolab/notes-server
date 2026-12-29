import fs from "fs";
import path from "path";

import { CONFIG } from "@/utils/config";
import { Database } from "@/utils/sqlite";

export const rebuildDatabase = async () => {
  if (!fs.existsSync(CONFIG.dbPath)) {
    fs.mkdirSync(CONFIG.dbPath);
  }
  // Foreign keys must be off to drop tables that others refer to
  const db = new Database(
    path.resolve(CONFIG.dbPath, "notes.sqlite"), { foreignKeys: false });

  const LAST_BUILD_ID =  "lastBuildId INTEGER NOT NULL REFERENCES builds (id) ON DELETE RESTRICT"

  // If anything fails, the connection is closed without a commit,
  // which leaves the old database unchanged
  try {
    await db.exec("BEGIN TRANSACTION");
    await db.exec("PRAGMA user_version = 0");

    await db.exec(`
        DROP TABLE IF EXISTS builds;
        CREATE TABLE builds
        (
            id        INTEGER PRIMARY KEY AUTOINCREMENT,
            path      TEXT NOT NULL,
            timestamp TIMESTAMP     DEFAULT CURRENT_TIMESTAMP,
            output    TEXT NOT NULL DEFAULT ''
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS collections;
        CREATE TABLE collections
        (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            path             TEXT    NOT NULL UNIQUE,
            title            TEXT    NOT NULL,
            subtitle         TEXT,
            public           BOOLEAN NOT NULL DEFAULT 0,
            language         TEXT    NOT NULL DEFAULT 'en',
            coverImg         TEXT,
            recursiveContent BOOLEAN NOT NULL DEFAULT 0,
            content          TEXT,
            ${LAST_BUILD_ID}
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS books;
        CREATE TABLE books
        (
            id                   INTEGER PRIMARY KEY AUTOINCREMENT,
            path                 TEXT    NOT NULL UNIQUE,
            title                TEXT    NOT NULL,
            subtitle             TEXT,
            public               BOOLEAN NOT NULL DEFAULT 0,
            language             TEXT    NOT NULL DEFAULT 'en',
            tocInHeader          BOOLEAN NOT NULL DEFAULT 1,
            coverImg             TEXT,
            requireLogin         BOOLEAN NOT NULL DEFAULT 0,
            quizThreshold        INTEGER          DEFAULT NULL,
            content              TEXT    NOT NULL,
            ${LAST_BUILD_ID}
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS groups;
        CREATE TABLE groups
        (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            name     TEXT NOT NULL UNIQUE
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS tokens;
        CREATE TABLE tokens
        (
            id     INTEGER PRIMARY KEY AUTOINCREMENT,
            token  TEXT NOT NULL UNIQUE
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS books_groups;
        CREATE TABLE books_groups
        (
            bookId  INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            groupId INTEGER DEFAULT NULL REFERENCES groups (id) ON DELETE SET NULL,
            tokenId INTEGER DEFAULT NULL REFERENCES tokens (id) ON DELETE SET NULL,
            position INTEGER NOT NULL,
            UNIQUE (bookId, groupId, tokenId),
            UNIQUE (bookId, position)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS chapters;
        CREATE TABLE chapters
        (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            path          TEXT    NOT NULL UNIQUE,
            title         TEXT    NOT NULL,
            omitAsChapter BOOLEAN NOT NULL DEFAULT 0,
            content       TEXT,
            ${LAST_BUILD_ID}
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS collections_collections;
        CREATE TABLE collections_collections
        (
            collectionId    INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
            subCollectionId INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
            position        INTEGER NOT NULL,
            explicit        BOOLEAN NOT NULL,
            ${LAST_BUILD_ID},

            UNIQUE (collectionId, subCollectionId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS collections_books;
        CREATE TABLE collections_books
        (
            collectionId INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
            bookId       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            position     INTEGER NOT NULL,
            explicit     BOOLEAN NOT NULL,
            ${LAST_BUILD_ID},

            UNIQUE (collectionId, bookId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS books_chapters;
        CREATE TABLE books_chapters
        (
            bookId      INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            chapterId   INTEGER NOT NULL REFERENCES chapters (id) ON DELETE CASCADE,
            position    INTEGER NOT NULL,
            ${LAST_BUILD_ID},

            UNIQUE (bookId, chapterId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS questions;
        CREATE TABLE questions
        (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            chapterId    INTEGER NOT NULL REFERENCES chapters (id) ON DELETE CASCADE,
            position     INTEGER NOT NULL,
            questionId   TEXT    NOT NULL,
            question     TEXT    NOT NULL,
            options      TEXT,
            answer       TEXT,
            maxPoints    INTEGER,
            maxAttempts  INTEGER,
            type         TEXT    NOT NULL,
            ${LAST_BUILD_ID},
            
            UNIQUE (chapterId, questionId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS users;
        CREATE TABLE users
        (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            accessToken  TEXT UNIQUE NOT NULL,
            name         TEXT DEFAULT NULL,
            surname      TEXT DEFAULT NULL,
            email        TEXT UNIQUE DEFAULT NULL,
            admin        BOOLEAN   NOT NULL DEFAULT 0,
            createdAt    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            lastUseAt    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS temporary_tokens;
        CREATE TABLE temporary_tokens
        (
            emailToken    TEXT PRIMARY KEY,
            userId        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            name          TEXT DEFAULT NULL,
            surname       TEXT DEFAULT NULL,
            email         TEXT UNIQUE DEFAULT NULL,
            expires       TIMESTAMP NOT NULL DEFAULT (DATETIME('now', '+30 minutes'))
        ); 
    `);

    await db.exec(`
        DROP TABLE IF EXISTS users_books;
        CREATE TABLE users_books
        (
            userId      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            bookId      INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            groupId     INTEGER NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
            
            UNIQUE (userId, bookId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS users_tokens;
        CREATE TABLE users_tokens
        (
            userId     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            tokenId    INTEGER NOT NULL REFERENCES tokens (id) ON DELETE CASCADE,
            
            UNIQUE (userId, tokenId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS answers;
        CREATE TABLE answers
        (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            createdAt   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            userId      INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            bookId      INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            groupId     INTEGER DEFAULT NULL REFERENCES groups (id) ON DELETE SET NULL,
            questionId  INTEGER NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
            answer      TEXT NOT NULL,
            isCorrect   BOOLEAN,
            points      INTEGER
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS uploads;
        CREATE TABLE uploads
        (
            answerId INTEGER NOT NULL REFERENCES answers (id) ON DELETE CASCADE,
            createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            filename TEXT NOT NULL,
            size INTEGER NOT NULL,
            UNIQUE (answerId, filename)
        );
    `);
    await db.exec(`
        CREATE INDEX IF NOT EXISTS idx_uploads_answerId ON uploads(answerId);
    `);

    await db.exec(`
        DROP TABLE IF EXISTS inheritables;
        CREATE TABLE inheritables
        (
            path        TEXT NOT NULL,
            type        TEXT NOT NULL,
            extra_data  TEXT,
            ${LAST_BUILD_ID},
            UNIQUE (path, type)
        )
    `);

    await db.exec(`
        DROP TABLE IF EXISTS loginmails;
        CREATE TABLE loginmails
        (
            path        TEXT NOT NULL,
            subject     TEXT NOT NULL,
            plain       TEXT NOT NULL,
            html        TEXT,
            ${LAST_BUILD_ID},
            UNIQUE (path)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS book_admins;
        CREATE TABLE book_admins
        (
            email       TEXT NOT NULL,
            bookId     INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
            UNIQUE (email, bookId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS collection_admins;
        CREATE TABLE collection_admins
        (
            email         TEXT NOT NULL,
            collectionId  INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
            UNIQUE (email, collectionId)
        );
    `);

    await db.exec(`
        DROP TABLE IF EXISTS redirections;
        CREATE TABLE redirections
        (
            path        TEXT NOT NULL,
            target      TEXT NOT NULL,
            ${LAST_BUILD_ID},
            UNIQUE (path)
        );
    `);

    await db.exec("COMMIT");
  }
  finally {
    db.close();
  }
}
