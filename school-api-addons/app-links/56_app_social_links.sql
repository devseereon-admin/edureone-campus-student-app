-- Optional: the API creates this table by itself on first use.
-- School social links shown in the Edureone Campus student app.
-- scope_key = a branch's institute_uuid, or '*' for all branches.
CREATE TABLE IF NOT EXISTS app_social_links (
  scope_key     VARCHAR(64)  NOT NULL PRIMARY KEY,
  facebook_url  VARCHAR(500) NULL,
  instagram_url VARCHAR(500) NULL,
  x_url         VARCHAR(500) NULL,
  youtube_url   VARCHAR(500) NULL,
  website_url   VARCHAR(500) NULL,
  updated_by    BIGINT       NULL,
  updated_at    DATETIME     NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Rollback: DROP TABLE IF EXISTS app_social_links;
