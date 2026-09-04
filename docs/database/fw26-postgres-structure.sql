/*
 Navicat Premium Dump SQL

 Source Server         : Postgres - Localhost
 Source Server Type    : PostgreSQL
 Source Server Version : 170009 (170009)
 Source Host           : localhost:4333
 Source Catalog        : postgres
 Source Schema         : fw26v2

 Target Server Type    : PostgreSQL
 Target Server Version : 170009 (170009)
 File Encoding         : 65001

 Date: 11/08/2026 08:14:23
*/


-- ----------------------------
-- Type structure for api_sync_log_jenis_operasi
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."api_sync_log_jenis_operasi";
CREATE TYPE "fw26v2"."api_sync_log_jenis_operasi" AS ENUM (
  'push',
  'pull',
  'webhook'
);
ALTER TYPE "fw26v2"."api_sync_log_jenis_operasi" OWNER TO "postgres";

-- ----------------------------
-- Type structure for api_sync_log_nama_sistem
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."api_sync_log_nama_sistem";
CREATE TYPE "fw26v2"."api_sync_log_nama_sistem" AS ENUM (
  'siskop2mi',
  'kp2mi',
  'peduliwni',
  'kemlu',
  'plataran_sehat',
  'lpdp',
  'kki',
  'satu_sehat'
);
ALTER TYPE "fw26v2"."api_sync_log_nama_sistem" OWNER TO "postgres";

-- ----------------------------
-- Type structure for api_sync_log_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."api_sync_log_status";
CREATE TYPE "fw26v2"."api_sync_log_status" AS ENUM (
  'sukses',
  'gagal',
  'timeout'
);
ALTER TYPE "fw26v2"."api_sync_log_status" OWNER TO "postgres";

-- ----------------------------
-- Type structure for customers_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."customers_status";
CREATE TYPE "fw26v2"."customers_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'PROSPECT',
  'BLOCKED'
);
ALTER TYPE "fw26v2"."customers_status" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_berita_jenis
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_berita_jenis";
CREATE TYPE "fw26v2"."fw_berita_jenis" AS ENUM (
  'berita',
  'blog',
  'pengumuman'
);
ALTER TYPE "fw26v2"."fw_berita_jenis" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_berita_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_berita_status";
CREATE TYPE "fw26v2"."fw_berita_status" AS ENUM (
  'draft',
  'published',
  'archived'
);
ALTER TYPE "fw26v2"."fw_berita_status" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_chat_conversation_kind
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_chat_conversation_kind";
CREATE TYPE "fw26v2"."fw_chat_conversation_kind" AS ENUM (
  'direct',
  'group'
);
ALTER TYPE "fw26v2"."fw_chat_conversation_kind" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_chat_participant_role
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_chat_participant_role";
CREATE TYPE "fw26v2"."fw_chat_participant_role" AS ENUM (
  'member',
  'admin'
);
ALTER TYPE "fw26v2"."fw_chat_participant_role" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_inbox_message_recipient_folder
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_inbox_message_recipient_folder";
CREATE TYPE "fw26v2"."fw_inbox_message_recipient_folder" AS ENUM (
  'inbox',
  'archive',
  'spam',
  'trash'
);
ALTER TYPE "fw26v2"."fw_inbox_message_recipient_folder" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_inbox_message_sender_folder
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_inbox_message_sender_folder";
CREATE TYPE "fw26v2"."fw_inbox_message_sender_folder" AS ENUM (
  'sent',
  'trash'
);
ALTER TYPE "fw26v2"."fw_inbox_message_sender_folder" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_inbox_message_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_inbox_message_status";
CREATE TYPE "fw26v2"."fw_inbox_message_status" AS ENUM (
  'draft',
  'sent'
);
ALTER TYPE "fw26v2"."fw_inbox_message_status" OWNER TO "postgres";

-- ----------------------------
-- Type structure for fw_modules_onview
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."fw_modules_onview";
CREATE TYPE "fw26v2"."fw_modules_onview" AS ENUM (
  'tabpanel',
  'panel',
  'modal',
  'iframe',
  'tab-no-close'
);
ALTER TYPE "fw26v2"."fw_modules_onview" OWNER TO "postgres";

-- ----------------------------
-- Type structure for notifikasi_jenis
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."notifikasi_jenis";
CREATE TYPE "fw26v2"."notifikasi_jenis" AS ENUM (
  'info',
  'sukses',
  'peringatan',
  'darurat'
);
ALTER TYPE "fw26v2"."notifikasi_jenis" OWNER TO "postgres";

-- ----------------------------
-- Type structure for orders_payment_method
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."orders_payment_method";
CREATE TYPE "fw26v2"."orders_payment_method" AS ENUM (
  'TRANSFER',
  'COD',
  'CREDIT_CARD',
  'QRIS',
  'EWALLET'
);
ALTER TYPE "fw26v2"."orders_payment_method" OWNER TO "postgres";

-- ----------------------------
-- Type structure for orders_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."orders_status";
CREATE TYPE "fw26v2"."orders_status" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'RETURNED'
);
ALTER TYPE "fw26v2"."orders_status" OWNER TO "postgres";

-- ----------------------------
-- Type structure for user_tokens_token_type
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."user_tokens_token_type";
CREATE TYPE "fw26v2"."user_tokens_token_type" AS ENUM (
  'refresh',
  'blacklist'
);
ALTER TYPE "fw26v2"."user_tokens_token_type" OWNER TO "postgres";

-- ----------------------------
-- Type structure for users_status
-- ----------------------------
DROP TYPE IF EXISTS "fw26v2"."users_status";
CREATE TYPE "fw26v2"."users_status" AS ENUM (
  'aktif',
  'nonaktif',
  'suspend'
);
ALTER TYPE "fw26v2"."users_status" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for ex_customers_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."ex_customers_id_seq";
CREATE SEQUENCE "fw26v2"."ex_customers_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 2147483647
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."ex_customers_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for ex_orders_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."ex_orders_id_seq";
CREATE SEQUENCE "fw26v2"."ex_orders_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."ex_orders_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_berita_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_berita_id_seq";
CREATE SEQUENCE "fw26v2"."fw_berita_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_berita_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_chat_attachment_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_chat_attachment_id_seq";
CREATE SEQUENCE "fw26v2"."fw_chat_attachment_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_chat_attachment_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_chat_conversation_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_chat_conversation_id_seq";
CREATE SEQUENCE "fw26v2"."fw_chat_conversation_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_chat_conversation_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_chat_message_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_chat_message_id_seq";
CREATE SEQUENCE "fw26v2"."fw_chat_message_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_chat_message_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_chat_participant_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_chat_participant_id_seq";
CREATE SEQUENCE "fw26v2"."fw_chat_participant_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_chat_participant_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_group_has_actions_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_group_has_actions_id_seq";
CREATE SEQUENCE "fw26v2"."fw_group_has_actions_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_group_has_actions_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_group_has_modules_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_group_has_modules_id_seq";
CREATE SEQUENCE "fw26v2"."fw_group_has_modules_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_group_has_modules_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_group_has_users_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_group_has_users_id_seq";
CREATE SEQUENCE "fw26v2"."fw_group_has_users_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_group_has_users_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_groups_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_groups_id_seq";
CREATE SEQUENCE "fw26v2"."fw_groups_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_groups_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_inbox_message_attachment_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_inbox_message_attachment_id_seq";
CREATE SEQUENCE "fw26v2"."fw_inbox_message_attachment_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_inbox_message_attachment_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_inbox_message_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_inbox_message_id_seq";
CREATE SEQUENCE "fw26v2"."fw_inbox_message_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_inbox_message_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_log_activity_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_log_activity_id_seq";
CREATE SEQUENCE "fw26v2"."fw_log_activity_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_log_activity_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_meta_meta_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_meta_meta_id_seq";
CREATE SEQUENCE "fw26v2"."fw_meta_meta_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 2147483647
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_meta_meta_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_notifikasi_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_notifikasi_id_seq";
CREATE SEQUENCE "fw26v2"."fw_notifikasi_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_notifikasi_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_user_has_actions_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_user_has_actions_id_seq";
CREATE SEQUENCE "fw26v2"."fw_user_has_actions_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_user_has_actions_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_user_has_modules_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_user_has_modules_id_seq";
CREATE SEQUENCE "fw26v2"."fw_user_has_modules_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_user_has_modules_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Sequence structure for fw_users_id_seq
-- ----------------------------
DROP SEQUENCE IF EXISTS "fw26v2"."fw_users_id_seq";
CREATE SEQUENCE "fw26v2"."fw_users_id_seq" 
INCREMENT 1
MINVALUE  1
MAXVALUE 9223372036854775807
START 1
CACHE 1;
ALTER SEQUENCE "fw26v2"."fw_users_id_seq" OWNER TO "postgres";

-- ----------------------------
-- Table structure for ex_customers
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."ex_customers";
CREATE TABLE "fw26v2"."ex_customers" (
  "id" int4 NOT NULL DEFAULT nextval('"fw26v2".ex_customers_id_seq'::regclass),
  "code" varchar(20) COLLATE "pg_catalog"."default" NOT NULL,
  "name" varchar(120) COLLATE "pg_catalog"."default" NOT NULL,
  "company" varchar(120) COLLATE "pg_catalog"."default",
  "country" varchar(60) COLLATE "pg_catalog"."default",
  "city" varchar(80) COLLATE "pg_catalog"."default",
  "representative" varchar(100) COLLATE "pg_catalog"."default",
  "email" varchar(120) COLLATE "pg_catalog"."default",
  "phone" varchar(30) COLLATE "pg_catalog"."default",
  "status" "fw26v2"."customers_status" DEFAULT 'ACTIVE'::fw26v2.customers_status,
  "verified" bool DEFAULT false,
  "date_added" date NOT NULL,
  "last_order_date" date,
  "total_spent" numeric(12,2) DEFAULT 0.00,
  "avatar_url" varchar(255) COLLATE "pg_catalog"."default" DEFAULT 'https://primevue.org/images/avatar/amyelsner.png'::character varying,
  "notes" text COLLATE "pg_catalog"."default",
  "rating" int2,
  "created_at" timestamptz(6) DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamptz(6) DEFAULT CURRENT_TIMESTAMP
)
;
ALTER TABLE "fw26v2"."ex_customers" OWNER TO "postgres";

-- ----------------------------
-- Table structure for ex_orders
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."ex_orders";
CREATE TABLE "fw26v2"."ex_orders" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".ex_orders_id_seq'::regclass),
  "customer_id" int4 NOT NULL,
  "order_number" varchar(30) COLLATE "pg_catalog"."default" NOT NULL,
  "order_date" date NOT NULL,
  "total_amount" numeric(12,2) NOT NULL,
  "status" "fw26v2"."orders_status" DEFAULT 'PENDING'::fw26v2.orders_status,
  "payment_method" "fw26v2"."orders_payment_method" DEFAULT 'TRANSFER'::fw26v2.orders_payment_method,
  "shipping_city" varchar(80) COLLATE "pg_catalog"."default",
  "shipping_country" varchar(60) COLLATE "pg_catalog"."default",
  "notes" text COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6) DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamptz(6) DEFAULT CURRENT_TIMESTAMP
)
;
ALTER TABLE "fw26v2"."ex_orders" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_actions
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_actions";
CREATE TABLE "fw26v2"."fw_actions" (
  "module_id" varchar(80) COLLATE "pg_catalog"."default" NOT NULL,
  "action_id" varchar(120) COLLATE "pg_catalog"."default" NOT NULL,
  "option" varchar(80) COLLATE "pg_catalog"."default",
  "action" varchar(80) COLLATE "pg_catalog"."default",
  "description" text COLLATE "pg_catalog"."default",
  "log" int4,
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_actions" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_berita
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_berita";
CREATE TABLE "fw26v2"."fw_berita" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_berita_id_seq'::regclass),
  "judul" varchar(512) COLLATE "pg_catalog"."default",
  "slug" varchar(255) COLLATE "pg_catalog"."default",
  "ringkasan" varchar(1024) COLLATE "pg_catalog"."default",
  "isi" text COLLATE "pg_catalog"."default",
  "jenis" "fw26v2"."fw_berita_jenis",
  "status" "fw26v2"."fw_berita_status",
  "pinned" bool,
  "gambar_url" varchar(512) COLLATE "pg_catalog"."default",
  "published_at" timestamptz(6),
  "meta" json,
  "created_by" varchar(50) COLLATE "pg_catalog"."default",
  "updated_by" varchar(50) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6),
  "publish_start" timestamptz(6),
  "publish_end" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_berita" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_berita"."slug" IS 'URL-friendly; unik per koperasi';
COMMENT ON COLUMN "fw26v2"."fw_berita"."ringkasan" IS 'Cuplikan untuk daftar/kartu';
COMMENT ON COLUMN "fw26v2"."fw_berita"."isi" IS 'Isi artikel (teks/HTML ringan)';
COMMENT ON COLUMN "fw26v2"."fw_berita"."pinned" IS '1 = sematkan di atas (pengumuman penting)';
COMMENT ON COLUMN "fw26v2"."fw_berita"."gambar_url" IS 'URL gambar utama (opsional)';
COMMENT ON COLUMN "fw26v2"."fw_berita"."published_at" IS 'Waktu tayang; diisi saat status=published';
COMMENT ON COLUMN "fw26v2"."fw_berita"."publish_start" IS 'Mulai jadwal tayang (wajib saat status=published)';
COMMENT ON COLUMN "fw26v2"."fw_berita"."publish_end" IS 'Akhir jadwal tayang (opsional)';

-- ----------------------------
-- Table structure for fw_chat_attachment
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_attachment";
CREATE TABLE "fw26v2"."fw_chat_attachment" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_chat_attachment_id_seq'::regclass),
  "message_id" int8,
  "storage_path" varchar(1024) COLLATE "pg_catalog"."default",
  "original_name" varchar(512) COLLATE "pg_catalog"."default",
  "mime" varchar(255) COLLATE "pg_catalog"."default",
  "size_bytes" int8,
  "meta" json,
  "created_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_attachment" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_chat_conversation
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_conversation";
CREATE TABLE "fw26v2"."fw_chat_conversation" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_chat_conversation_id_seq'::regclass),
  "kind" "fw26v2"."fw_chat_conversation_kind",
  "title" varchar(255) COLLATE "pg_catalog"."default",
  "fw_group_id" varchar(255) COLLATE "pg_catalog"."default",
  "created_by" varchar(50) COLLATE "pg_catalog"."default",
  "last_message_at" timestamptz(6),
  "meta" json,
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_conversation" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_chat_conversation"."title" IS 'Nama tampilan opsional (utama untuk group)';
COMMENT ON COLUMN "fw26v2"."fw_chat_conversation"."fw_group_id" IS 'Wajib jika kind=group; FK ke fw_groups.group_id';
COMMENT ON COLUMN "fw26v2"."fw_chat_conversation"."created_by" IS 'fw_users.user_id';
COMMENT ON COLUMN "fw26v2"."fw_chat_conversation"."last_message_at" IS 'Denormalisasi urutan daftar percakapan';

-- ----------------------------
-- Table structure for fw_chat_direct_index
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_direct_index";
CREATE TABLE "fw26v2"."fw_chat_direct_index" (
  "conversation_id" int8 NOT NULL,
  "user_low" varchar(50) COLLATE "pg_catalog"."default",
  "user_high" varchar(50) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_direct_index" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_chat_message
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_message";
CREATE TABLE "fw26v2"."fw_chat_message" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_chat_message_id_seq'::regclass),
  "conversation_id" int8,
  "sender_user_id" varchar(50) COLLATE "pg_catalog"."default",
  "body" text COLLATE "pg_catalog"."default",
  "reply_to_message_id" int8,
  "meta" json,
  "created_at" timestamptz(6),
  "edited_at" timestamptz(6),
  "deleted_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_message" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_chat_message_read
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_message_read";
CREATE TABLE "fw26v2"."fw_chat_message_read" (
  "message_id" int8 NOT NULL,
  "user_id" varchar(50) COLLATE "pg_catalog"."default" NOT NULL,
  "read_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_message_read" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_chat_participant
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_chat_participant";
CREATE TABLE "fw26v2"."fw_chat_participant" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_chat_participant_id_seq'::regclass),
  "conversation_id" int8,
  "user_id" varchar(50) COLLATE "pg_catalog"."default",
  "role" "fw26v2"."fw_chat_participant_role",
  "joined_at" timestamptz(6),
  "last_read_message_id" int8,
  "muted_until" timestamptz(6),
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_chat_participant" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_chat_participant"."last_read_message_id" IS 'ID pesan terakhir yang dianggap dibaca (tanpa FK silang ke tabel pesan)';

-- ----------------------------
-- Table structure for fw_group_has_actions
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_group_has_actions";
CREATE TABLE "fw26v2"."fw_group_has_actions" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_group_has_actions_id_seq'::regclass),
  "group_id" varchar(255) COLLATE "pg_catalog"."default",
  "module_id" varchar(80) COLLATE "pg_catalog"."default",
  "action_id" varchar(120) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_group_has_actions" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_group_has_modules
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_group_has_modules";
CREATE TABLE "fw26v2"."fw_group_has_modules" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_group_has_modules_id_seq'::regclass),
  "group_id" varchar(255) COLLATE "pg_catalog"."default",
  "module_id" varchar(80) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_group_has_modules" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_group_has_users
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_group_has_users";
CREATE TABLE "fw26v2"."fw_group_has_users" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_group_has_users_id_seq'::regclass),
  "group_id" varchar(255) COLLATE "pg_catalog"."default",
  "user_id" varchar(255) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_group_has_users" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_groups
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_groups";
CREATE TABLE "fw26v2"."fw_groups" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_groups_id_seq'::regclass),
  "group_id" varchar(255) COLLATE "pg_catalog"."default",
  "name" varchar(255) COLLATE "pg_catalog"."default",
  "description" text COLLATE "pg_catalog"."default",
  "level" int2,
  "active" int2,
  "color" varchar(32) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_groups" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_groups"."color" IS 'Warna tag UI (#RRGGBB); dipakai label group di tabel pengguna';

-- ----------------------------
-- Table structure for fw_inbox_message
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_inbox_message";
CREATE TABLE "fw26v2"."fw_inbox_message" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_inbox_message_id_seq'::regclass),
  "sender_user_id" varchar(50) COLLATE "pg_catalog"."default",
  "recipient_user_id" varchar(50) COLLATE "pg_catalog"."default",
  "subject" varchar(512) COLLATE "pg_catalog"."default",
  "body" text COLLATE "pg_catalog"."default",
  "status" "fw26v2"."fw_inbox_message_status",
  "read_at" timestamptz(6),
  "recipient_folder" "fw26v2"."fw_inbox_message_recipient_folder",
  "sender_folder" "fw26v2"."fw_inbox_message_sender_folder",
  "draft_trash" bool,
  "starred_recipient" bool,
  "starred_sender" bool,
  "category" varchar(64) COLLATE "pg_catalog"."default",
  "meta" json,
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_inbox_message" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_inbox_message"."recipient_user_id" IS 'NULL = draf belum ditujukan';
COMMENT ON COLUMN "fw26v2"."fw_inbox_message"."read_at" IS 'Waktu penerima membuka (status=sent)';
COMMENT ON COLUMN "fw26v2"."fw_inbox_message"."draft_trash" IS '1 = draf di folder sampah';
COMMENT ON COLUMN "fw26v2"."fw_inbox_message"."category" IS 'Label kategori (mis. Keuangan, SDM)';

-- ----------------------------
-- Table structure for fw_inbox_message_attachment
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_inbox_message_attachment";
CREATE TABLE "fw26v2"."fw_inbox_message_attachment" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_inbox_message_attachment_id_seq'::regclass),
  "message_id" int8 NOT NULL,
  "file_name" varchar(512) COLLATE "pg_catalog"."default" NOT NULL DEFAULT ''::character varying,
  "mime_type" varchar(255) COLLATE "pg_catalog"."default",
  "file_size" int8 NOT NULL DEFAULT 0,
  "file_data" bytea NOT NULL,
  "created_by" varchar(50) COLLATE "pg_catalog"."default" NOT NULL,
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_inbox_message_attachment" OWNER TO "postgres";
COMMENT ON COLUMN "fw26v2"."fw_inbox_message_attachment"."file_data" IS 'Isi file (bytea); API expose sebagai base64';
COMMENT ON TABLE "fw26v2"."fw_inbox_message_attachment" IS 'Lampiran biner pesan inbox (draf/terkirim); modul fw-inbox-message';

-- ----------------------------
-- Table structure for fw_jwt_refresh_tokens
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_jwt_refresh_tokens";
CREATE TABLE "fw26v2"."fw_jwt_refresh_tokens" (
  "token_hash" varchar(64) COLLATE "pg_catalog"."default" NOT NULL,
  "user_id" varchar(64) COLLATE "pg_catalog"."default" NOT NULL,
  "session_id" varchar(64) COLLATE "pg_catalog"."default" NOT NULL,
  "expires_at" timestamptz(6) NOT NULL,
  "created_at" timestamptz(6) NOT NULL,
  "revoked_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_jwt_refresh_tokens" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_jwt_revoked_jti
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_jwt_revoked_jti";
CREATE TABLE "fw26v2"."fw_jwt_revoked_jti" (
  "jti" varchar(64) COLLATE "pg_catalog"."default" NOT NULL,
  "expires_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_jwt_revoked_jti" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_log_activity
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_log_activity";
CREATE TABLE "fw26v2"."fw_log_activity" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_log_activity_id_seq'::regclass),
  "session_id" varchar(255) COLLATE "pg_catalog"."default",
  "user_id" varchar(255) COLLATE "pg_catalog"."default",
  "username" varchar(255) COLLATE "pg_catalog"."default",
  "date" timestamptz(6),
  "remote_addr" varchar(45) COLLATE "pg_catalog"."default",
  "client_addr" varchar(45) COLLATE "pg_catalog"."default",
  "module" varchar(80) COLLATE "pg_catalog"."default",
  "action" varchar(120) COLLATE "pg_catalog"."default",
  "status" varchar(50) COLLATE "pg_catalog"."default",
  "data" text COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_log_activity" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_meta
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_meta";
CREATE TABLE "fw26v2"."fw_meta" (
  "meta_id" int4 NOT NULL DEFAULT nextval('"fw26v2".fw_meta_meta_id_seq'::regclass),
  "meta_key" varchar(255) COLLATE "pg_catalog"."default",
  "meta_desc" varchar(255) COLLATE "pg_catalog"."default",
  "meta_type" varchar(255) COLLATE "pg_catalog"."default",
  "meta_value" varchar(255) COLLATE "pg_catalog"."default",
  "aktif" int4 NOT NULL DEFAULT 1,
  "user_input" varchar(255) COLLATE "pg_catalog"."default",
  "tgl_input" timestamp(6),
  "user_update" varchar(255) COLLATE "pg_catalog"."default",
  "tgl_update" timestamp(6),
  "flag" int2,
  "is_item" int4 DEFAULT 1,
  "kode" varchar(50) COLLATE "pg_catalog"."default",
  "kode_parent" varchar(50) COLLATE "pg_catalog"."default",
  "tipe" int4
)
;
ALTER TABLE "fw26v2"."fw_meta" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_modules
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_modules";
CREATE TABLE "fw26v2"."fw_modules" (
  "module_id" varchar(80) COLLATE "pg_catalog"."default" NOT NULL,
  "module" varchar(45) COLLATE "pg_catalog"."default",
  "name" varchar(255) COLLATE "pg_catalog"."default",
  "description" text COLLATE "pg_catalog"."default",
  "menu" varchar(255) COLLATE "pg_catalog"."default",
  "icon" varchar(255) COLLATE "pg_catalog"."default",
  "active" int2,
  "onmenu" int2,
  "onview" "fw26v2"."fw_modules_onview",
  "sort_order" int4,
  "meta" json,
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_modules" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_notifikasi
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_notifikasi";
CREATE TABLE "fw26v2"."fw_notifikasi" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_notifikasi_id_seq'::regclass),
  "user_id" varchar(255) COLLATE "pg_catalog"."default" NOT NULL,
  "jenis" varchar(64) COLLATE "pg_catalog"."default" NOT NULL DEFAULT 'info'::character varying,
  "judul" varchar(255) COLLATE "pg_catalog"."default" NOT NULL DEFAULT ''::character varying,
  "pesan" text COLLATE "pg_catalog"."default",
  "read_at" timestamptz(6),
  "module_id" varchar(80) COLLATE "pg_catalog"."default",
  "entity_type" varchar(64) COLLATE "pg_catalog"."default",
  "entity_id" varchar(64) COLLATE "pg_catalog"."default",
  "meta" json,
  "created_at" timestamptz(6) DEFAULT now(),
  "updated_at" timestamptz(6) DEFAULT now()
)
;
ALTER TABLE "fw26v2"."fw_notifikasi" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_sessions
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_sessions";
CREATE TABLE "fw26v2"."fw_sessions" (
  "session_id" varchar(255) COLLATE "pg_catalog"."default" NOT NULL,
  "user_id" varchar(255) COLLATE "pg_catalog"."default",
  "group_id" varchar(50) COLLATE "pg_catalog"."default",
  "ip_address" varchar(45) COLLATE "pg_catalog"."default",
  "user_agent" text COLLATE "pg_catalog"."default",
  "time_login" timestamptz(6),
  "time_updated" timestamptz(6),
  "time_logout" timestamptz(6),
  "logout_status" varchar(20) COLLATE "pg_catalog"."default",
  "kode_client" varchar(50) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_sessions" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_user_has_actions
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_user_has_actions";
CREATE TABLE "fw26v2"."fw_user_has_actions" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_user_has_actions_id_seq'::regclass),
  "user_id" varchar(255) COLLATE "pg_catalog"."default",
  "module_id" varchar(80) COLLATE "pg_catalog"."default",
  "action_id" varchar(120) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_user_has_actions" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_user_has_modules
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_user_has_modules";
CREATE TABLE "fw26v2"."fw_user_has_modules" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_user_has_modules_id_seq'::regclass),
  "user_id" varchar(255) COLLATE "pg_catalog"."default",
  "module_id" varchar(80) COLLATE "pg_catalog"."default",
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_user_has_modules" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_user_id_legacy_map
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_user_id_legacy_map";
CREATE TABLE "fw26v2"."fw_user_id_legacy_map" (
  "old_user_id" varchar(50) COLLATE "pg_catalog"."default" NOT NULL,
  "new_user_id" varchar(50) COLLATE "pg_catalog"."default" NOT NULL,
  "username" varchar(255) COLLATE "pg_catalog"."default",
  "migrated_at" timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
)
;
ALTER TABLE "fw26v2"."fw_user_id_legacy_map" OWNER TO "postgres";

-- ----------------------------
-- Table structure for fw_users
-- ----------------------------
DROP TABLE IF EXISTS "fw26v2"."fw_users";
CREATE TABLE "fw26v2"."fw_users" (
  "id" int8 NOT NULL DEFAULT nextval('"fw26v2".fw_users_id_seq'::regclass),
  "user_id" varchar(50) COLLATE "pg_catalog"."default",
  "username" varchar(255) COLLATE "pg_catalog"."default",
  "password" varchar(255) COLLATE "pg_catalog"."default",
  "nama" varchar(100) COLLATE "pg_catalog"."default",
  "email" varchar(255) COLLATE "pg_catalog"."default",
  "no_hp" varchar(50) COLLATE "pg_catalog"."default",
  "nik" varchar(50) COLLATE "pg_catalog"."default",
  "active" int2,
  "isadmin" int2,
  "avatar" varchar(255) COLLATE "pg_catalog"."default",
  "last_login" timestamptz(6),
  "meta" json,
  "param01" varchar(255) COLLATE "pg_catalog"."default",
  "param02" varchar(255) COLLATE "pg_catalog"."default",
  "param03" varchar(255) COLLATE "pg_catalog"."default",
  "param04" varchar(255) COLLATE "pg_catalog"."default",
  "param05" varchar(255) COLLATE "pg_catalog"."default",
  "param06" varchar(255) COLLATE "pg_catalog"."default",
  "param07" varchar(255) COLLATE "pg_catalog"."default",
  "param08" varchar(255) COLLATE "pg_catalog"."default",
  "param09" varchar(255) COLLATE "pg_catalog"."default",
  "param10" varchar(255) COLLATE "pg_catalog"."default",
  "token" varchar(255) COLLATE "pg_catalog"."default",
  "user_input" varchar(50) COLLATE "pg_catalog"."default",
  "tgl_input" timestamptz(6),
  "user_update" varchar(50) COLLATE "pg_catalog"."default",
  "tgl_update" timestamptz(6),
  "created_at" timestamptz(6),
  "updated_at" timestamptz(6)
)
;
ALTER TABLE "fw26v2"."fw_users" OWNER TO "postgres";

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."ex_customers_id_seq"
OWNED BY "fw26v2"."ex_customers"."id";
SELECT setval('"fw26v2"."ex_customers_id_seq"', 300, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."ex_orders_id_seq"
OWNED BY "fw26v2"."ex_orders"."id";
SELECT setval('"fw26v2"."ex_orders_id_seq"', 1085, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_berita_id_seq"
OWNED BY "fw26v2"."fw_berita"."id";
SELECT setval('"fw26v2"."fw_berita_id_seq"', 70, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_chat_attachment_id_seq"
OWNED BY "fw26v2"."fw_chat_attachment"."id";
SELECT setval('"fw26v2"."fw_chat_attachment_id_seq"', 1, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_chat_conversation_id_seq"
OWNED BY "fw26v2"."fw_chat_conversation"."id";
SELECT setval('"fw26v2"."fw_chat_conversation_id_seq"', 6, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_chat_message_id_seq"
OWNED BY "fw26v2"."fw_chat_message"."id";
SELECT setval('"fw26v2"."fw_chat_message_id_seq"', 5, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_chat_participant_id_seq"
OWNED BY "fw26v2"."fw_chat_participant"."id";
SELECT setval('"fw26v2"."fw_chat_participant_id_seq"', 13, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_group_has_actions_id_seq"
OWNED BY "fw26v2"."fw_group_has_actions"."id";
SELECT setval('"fw26v2"."fw_group_has_actions_id_seq"', 90577, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_group_has_modules_id_seq"
OWNED BY "fw26v2"."fw_group_has_modules"."id";
SELECT setval('"fw26v2"."fw_group_has_modules_id_seq"', 21107, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_group_has_users_id_seq"
OWNED BY "fw26v2"."fw_group_has_users"."id";
SELECT setval('"fw26v2"."fw_group_has_users_id_seq"', 1440, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_groups_id_seq"
OWNED BY "fw26v2"."fw_groups"."id";
SELECT setval('"fw26v2"."fw_groups_id_seq"', 44, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_inbox_message_attachment_id_seq"
OWNED BY "fw26v2"."fw_inbox_message_attachment"."id";
SELECT setval('"fw26v2"."fw_inbox_message_attachment_id_seq"', 1, false);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_inbox_message_id_seq"
OWNED BY "fw26v2"."fw_inbox_message"."id";
SELECT setval('"fw26v2"."fw_inbox_message_id_seq"', 5, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_log_activity_id_seq"
OWNED BY "fw26v2"."fw_log_activity"."id";
SELECT setval('"fw26v2"."fw_log_activity_id_seq"', 652, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_meta_meta_id_seq"
OWNED BY "fw26v2"."fw_meta"."meta_id";
SELECT setval('"fw26v2"."fw_meta_meta_id_seq"', 117, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_notifikasi_id_seq"
OWNED BY "fw26v2"."fw_notifikasi"."id";
SELECT setval('"fw26v2"."fw_notifikasi_id_seq"', 1, false);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_user_has_actions_id_seq"
OWNED BY "fw26v2"."fw_user_has_actions"."id";
SELECT setval('"fw26v2"."fw_user_has_actions_id_seq"', 1, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_user_has_modules_id_seq"
OWNED BY "fw26v2"."fw_user_has_modules"."id";
SELECT setval('"fw26v2"."fw_user_has_modules_id_seq"', 1, true);

-- ----------------------------
-- Alter sequences owned by
-- ----------------------------
ALTER SEQUENCE "fw26v2"."fw_users_id_seq"
OWNED BY "fw26v2"."fw_users"."id";
SELECT setval('"fw26v2"."fw_users_id_seq"', 1317, true);

-- ----------------------------
-- Primary Key structure for table ex_customers
-- ----------------------------
ALTER TABLE "fw26v2"."ex_customers" ADD CONSTRAINT "ex_customers_pkey" PRIMARY KEY ("id");

-- ----------------------------
-- Primary Key structure for table ex_orders
-- ----------------------------
ALTER TABLE "fw26v2"."ex_orders" ADD CONSTRAINT "ex_orders_pkey" PRIMARY KEY ("id");

-- ----------------------------
-- Primary Key structure for table fw_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_actions" ADD CONSTRAINT "idx_16635_primary" PRIMARY KEY ("module_id", "action_id");

-- ----------------------------
-- Indexes structure for table fw_berita
-- ----------------------------
CREATE INDEX "idx_16647_fk_fw_berita_created_by" ON "fw26v2"."fw_berita" USING btree (
  "created_by" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16647_fk_fw_berita_updated_by" ON "fw26v2"."fw_berita" USING btree (
  "updated_by" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_fw_berita_jenis" ON "fw26v2"."fw_berita" USING btree (
  "jenis" "pg_catalog"."enum_ops" ASC NULLS LAST
);
CREATE INDEX "idx_fw_berita_status_pub" ON "fw26v2"."fw_berita" USING btree (
  "status" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "published_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE UNIQUE INDEX "uk_fw_berita_slug" ON "fw26v2"."fw_berita" USING btree (
  "slug" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_berita
-- ----------------------------
ALTER TABLE "fw26v2"."fw_berita" ADD CONSTRAINT "idx_16647_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_chat_attachment
-- ----------------------------
CREATE INDEX "idx_16665_fw_chat_attachment_message_id" ON "fw26v2"."fw_chat_attachment" USING btree (
  "message_id" "pg_catalog"."int8_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_attachment
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_attachment" ADD CONSTRAINT "idx_16665_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_chat_conversation
-- ----------------------------
CREATE INDEX "idx_16675_fk_fw_chat_conversation_created_by" ON "fw26v2"."fw_chat_conversation" USING btree (
  "created_by" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16675_fw_chat_conversation_fw_group_id" ON "fw26v2"."fw_chat_conversation" USING btree (
  "fw_group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16675_fw_chat_conversation_kind_last_message_at" ON "fw26v2"."fw_chat_conversation" USING btree (
  "kind" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "last_message_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_conversation
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_conversation" ADD CONSTRAINT "idx_16675_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_chat_direct_index
-- ----------------------------
CREATE INDEX "idx_16684_fw_chat_direct_index_user_high" ON "fw26v2"."fw_chat_direct_index" USING btree (
  "user_high" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16684_fw_chat_direct_index_user_low" ON "fw26v2"."fw_chat_direct_index" USING btree (
  "user_low" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE UNIQUE INDEX "uk_fw_chat_direct_index_users" ON "fw26v2"."fw_chat_direct_index" USING btree (
  "user_low" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "user_high" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_direct_index
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_direct_index" ADD CONSTRAINT "idx_16684_primary" PRIMARY KEY ("conversation_id");

-- ----------------------------
-- Indexes structure for table fw_chat_message
-- ----------------------------
CREATE INDEX "idx_16692_fw_chat_message_conversation_created" ON "fw26v2"."fw_chat_message" USING btree (
  "conversation_id" "pg_catalog"."int8_ops" ASC NULLS LAST,
  "created_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16692_fw_chat_message_reply_to" ON "fw26v2"."fw_chat_message" USING btree (
  "reply_to_message_id" "pg_catalog"."int8_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16692_fw_chat_message_sender" ON "fw26v2"."fw_chat_message" USING btree (
  "sender_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_message
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_message" ADD CONSTRAINT "idx_16692_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_chat_message_read
-- ----------------------------
CREATE INDEX "idx_16701_fw_chat_message_read_user" ON "fw26v2"."fw_chat_message_read" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_message_read
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_message_read" ADD CONSTRAINT "idx_16701_primary" PRIMARY KEY ("message_id", "user_id");

-- ----------------------------
-- Indexes structure for table fw_chat_participant
-- ----------------------------
CREATE UNIQUE INDEX "idx_16709_fw_chat_participant_conversation_user" ON "fw26v2"."fw_chat_participant" USING btree (
  "conversation_id" "pg_catalog"."int8_ops" ASC NULLS LAST,
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16709_fw_chat_participant_user_id" ON "fw26v2"."fw_chat_participant" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_chat_participant
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_participant" ADD CONSTRAINT "idx_16709_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_group_has_actions
-- ----------------------------
CREATE UNIQUE INDEX "idx_16721_fw_group_action_unique" ON "fw26v2"."fw_group_has_actions" USING btree (
  "group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "action_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16721_fw_group_has_actions_module_id_action_id_foreign" ON "fw26v2"."fw_group_has_actions" USING btree (
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "action_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_group_has_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_actions" ADD CONSTRAINT "idx_16721_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_group_has_modules
-- ----------------------------
CREATE UNIQUE INDEX "idx_16730_fw_group_has_modules_group_id_module_id_unique" ON "fw26v2"."fw_group_has_modules" USING btree (
  "group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16730_fw_group_has_modules_module_id_foreign" ON "fw26v2"."fw_group_has_modules" USING btree (
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_group_has_modules
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_modules" ADD CONSTRAINT "idx_16730_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_group_has_users
-- ----------------------------
CREATE UNIQUE INDEX "idx_16738_fw_group_has_users_group_id_user_id_unique" ON "fw26v2"."fw_group_has_users" USING btree (
  "group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16738_fw_group_has_users_user_id_foreign" ON "fw26v2"."fw_group_has_users" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_group_has_users
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_users" ADD CONSTRAINT "idx_16738_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_groups
-- ----------------------------
CREATE UNIQUE INDEX "idx_16748_fw_groups_group_id_unique" ON "fw26v2"."fw_groups" USING btree (
  "group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_groups
-- ----------------------------
ALTER TABLE "fw26v2"."fw_groups" ADD CONSTRAINT "idx_16748_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_inbox_message
-- ----------------------------
CREATE INDEX "idx_16761_fk_fw_inbox_message_recipient" ON "fw26v2"."fw_inbox_message" USING btree (
  "recipient_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16761_fk_fw_inbox_message_sender" ON "fw26v2"."fw_inbox_message" USING btree (
  "sender_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_inbox_recipient" ON "fw26v2"."fw_inbox_message" USING btree (
  "recipient_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "status" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "recipient_folder" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "created_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE INDEX "idx_inbox_sender" ON "fw26v2"."fw_inbox_message" USING btree (
  "sender_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "status" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "sender_folder" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "created_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE INDEX "idx_inbox_sender_draft" ON "fw26v2"."fw_inbox_message" USING btree (
  "sender_user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "status" "pg_catalog"."enum_ops" ASC NULLS LAST,
  "draft_trash" "pg_catalog"."bool_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_inbox_message
-- ----------------------------
ALTER TABLE "fw26v2"."fw_inbox_message" ADD CONSTRAINT "idx_16761_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_inbox_message_attachment
-- ----------------------------
CREATE INDEX "idx_fw_inbox_message_attachment_created_by" ON "fw26v2"."fw_inbox_message_attachment" USING btree (
  "created_by" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_fw_inbox_message_attachment_message_id" ON "fw26v2"."fw_inbox_message_attachment" USING btree (
  "message_id" "pg_catalog"."int8_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_inbox_message_attachment
-- ----------------------------
ALTER TABLE "fw26v2"."fw_inbox_message_attachment" ADD CONSTRAINT "pk_fw_inbox_message_attachment" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_jwt_refresh_tokens
-- ----------------------------
CREATE INDEX "fw_jwt_refresh_tokens_expires_at_index" ON "fw26v2"."fw_jwt_refresh_tokens" USING btree (
  "expires_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE INDEX "fw_jwt_refresh_tokens_session_id_index" ON "fw26v2"."fw_jwt_refresh_tokens" USING btree (
  "session_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "fw_jwt_refresh_tokens_user_id_index" ON "fw26v2"."fw_jwt_refresh_tokens" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_jwt_refresh_tokens
-- ----------------------------
ALTER TABLE "fw26v2"."fw_jwt_refresh_tokens" ADD CONSTRAINT "fw_jwt_refresh_tokens_pkey" PRIMARY KEY ("token_hash");

-- ----------------------------
-- Indexes structure for table fw_jwt_revoked_jti
-- ----------------------------
CREATE INDEX "idx_16784_fw_jwt_revoked_jti_expires_at_index" ON "fw26v2"."fw_jwt_revoked_jti" USING btree (
  "expires_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_jwt_revoked_jti
-- ----------------------------
ALTER TABLE "fw26v2"."fw_jwt_revoked_jti" ADD CONSTRAINT "idx_16784_primary" PRIMARY KEY ("jti");

-- ----------------------------
-- Indexes structure for table fw_log_activity
-- ----------------------------
CREATE INDEX "idx_16790_fw_log_activity_session_id_foreign" ON "fw26v2"."fw_log_activity" USING btree (
  "session_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16790_fw_log_activity_user_id_foreign" ON "fw26v2"."fw_log_activity" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_log_activity
-- ----------------------------
ALTER TABLE "fw26v2"."fw_log_activity" ADD CONSTRAINT "idx_16790_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_meta
-- ----------------------------
CREATE INDEX "fw_meta_meta_key_idx" ON "fw26v2"."fw_meta" USING btree (
  "meta_key" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Uniques structure for table fw_meta
-- ----------------------------
ALTER TABLE "fw26v2"."fw_meta" ADD CONSTRAINT "fw_meta_meta_key_key" UNIQUE ("meta_key");

-- ----------------------------
-- Primary Key structure for table fw_meta
-- ----------------------------
ALTER TABLE "fw26v2"."fw_meta" ADD CONSTRAINT "fw_meta_pkey" PRIMARY KEY ("meta_id");

-- ----------------------------
-- Primary Key structure for table fw_modules
-- ----------------------------
ALTER TABLE "fw26v2"."fw_modules" ADD CONSTRAINT "idx_16818_primary" PRIMARY KEY ("module_id");

-- ----------------------------
-- Indexes structure for table fw_notifikasi
-- ----------------------------
CREATE INDEX "idx_fw_notifikasi_module_entity" ON "fw26v2"."fw_notifikasi" USING btree (
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "entity_type" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "entity_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_fw_notifikasi_user_created_at" ON "fw26v2"."fw_notifikasi" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "created_at" "pg_catalog"."timestamptz_ops" DESC NULLS FIRST
);
CREATE INDEX "idx_fw_notifikasi_user_read_at" ON "fw26v2"."fw_notifikasi" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "read_at" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_notifikasi
-- ----------------------------
ALTER TABLE "fw26v2"."fw_notifikasi" ADD CONSTRAINT "fw_notifikasi_pkey" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_sessions
-- ----------------------------
CREATE INDEX "idx_16849_fw_sessions_kode_client_user_id_index" ON "fw26v2"."fw_sessions" USING btree (
  "kode_client" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16849_fw_sessions_user_group_idx" ON "fw26v2"."fw_sessions" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "group_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "kode_client" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "time_logout" "pg_catalog"."timestamptz_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16849_fw_sessions_user_id_index" ON "fw26v2"."fw_sessions" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_sessions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_sessions" ADD CONSTRAINT "idx_16849_primary" PRIMARY KEY ("session_id");

-- ----------------------------
-- Indexes structure for table fw_user_has_actions
-- ----------------------------
CREATE UNIQUE INDEX "idx_16861_fw_user_action_unique" ON "fw26v2"."fw_user_has_actions" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "action_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16861_fw_user_has_actions_module_id_action_id_foreign" ON "fw26v2"."fw_user_has_actions" USING btree (
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "action_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_user_has_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_has_actions" ADD CONSTRAINT "idx_16861_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Indexes structure for table fw_user_has_modules
-- ----------------------------
CREATE INDEX "idx_16870_fw_user_has_modules_module_id_foreign" ON "fw26v2"."fw_user_has_modules" USING btree (
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE UNIQUE INDEX "idx_16870_fw_user_has_modules_user_id_module_id_unique" ON "fw26v2"."fw_user_has_modules" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "module_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_user_has_modules
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_has_modules" ADD CONSTRAINT "idx_16870_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Uniques structure for table fw_user_id_legacy_map
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_id_legacy_map" ADD CONSTRAINT "fw_user_id_legacy_map_new_user_id_key" UNIQUE ("new_user_id");

-- ----------------------------
-- Primary Key structure for table fw_user_id_legacy_map
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_id_legacy_map" ADD CONSTRAINT "fw_user_id_legacy_map_pkey" PRIMARY KEY ("old_user_id");

-- ----------------------------
-- Indexes structure for table fw_users
-- ----------------------------
CREATE INDEX "idx_16888_fw_users_user_id_active_index" ON "fw26v2"."fw_users" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "active" "pg_catalog"."int2_ops" ASC NULLS LAST
);
CREATE UNIQUE INDEX "idx_16888_fw_users_user_id_unique" ON "fw26v2"."fw_users" USING btree (
  "user_id" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);
CREATE INDEX "idx_16888_fw_users_username_active_index" ON "fw26v2"."fw_users" USING btree (
  "username" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST,
  "active" "pg_catalog"."int2_ops" ASC NULLS LAST
);
CREATE UNIQUE INDEX "idx_16888_fw_users_username_unique" ON "fw26v2"."fw_users" USING btree (
  "username" COLLATE "pg_catalog"."default" "pg_catalog"."text_ops" ASC NULLS LAST
);

-- ----------------------------
-- Primary Key structure for table fw_users
-- ----------------------------
ALTER TABLE "fw26v2"."fw_users" ADD CONSTRAINT "idx_16888_primary" PRIMARY KEY ("id");

-- ----------------------------
-- Foreign Keys structure for table ex_orders
-- ----------------------------
ALTER TABLE "fw26v2"."ex_orders" ADD CONSTRAINT "ex_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "fw26v2"."ex_customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_actions" ADD CONSTRAINT "fw_actions_module_id_foreign" FOREIGN KEY ("module_id") REFERENCES "fw26v2"."fw_modules" ("module_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_berita
-- ----------------------------
ALTER TABLE "fw26v2"."fw_berita" ADD CONSTRAINT "fk_fw_berita_created_by" FOREIGN KEY ("created_by") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_berita" ADD CONSTRAINT "fk_fw_berita_updated_by" FOREIGN KEY ("updated_by") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_attachment
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_attachment" ADD CONSTRAINT "fk_fw_chat_attachment_message" FOREIGN KEY ("message_id") REFERENCES "fw26v2"."fw_chat_message" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_conversation
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_conversation" ADD CONSTRAINT "fk_fw_chat_conversation_created_by" FOREIGN KEY ("created_by") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_conversation" ADD CONSTRAINT "fk_fw_chat_conversation_group" FOREIGN KEY ("fw_group_id") REFERENCES "fw26v2"."fw_groups" ("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_direct_index
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_direct_index" ADD CONSTRAINT "fk_fw_chat_direct_index_conversation" FOREIGN KEY ("conversation_id") REFERENCES "fw26v2"."fw_chat_conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_direct_index" ADD CONSTRAINT "fk_fw_chat_direct_index_user_high" FOREIGN KEY ("user_high") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_direct_index" ADD CONSTRAINT "fk_fw_chat_direct_index_user_low" FOREIGN KEY ("user_low") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_message
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_message" ADD CONSTRAINT "fk_fw_chat_message_conversation" FOREIGN KEY ("conversation_id") REFERENCES "fw26v2"."fw_chat_conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_message" ADD CONSTRAINT "fk_fw_chat_message_reply" FOREIGN KEY ("reply_to_message_id") REFERENCES "fw26v2"."fw_chat_message" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_message" ADD CONSTRAINT "fk_fw_chat_message_sender" FOREIGN KEY ("sender_user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_message_read
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_message_read" ADD CONSTRAINT "fk_fw_chat_message_read_message" FOREIGN KEY ("message_id") REFERENCES "fw26v2"."fw_chat_message" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_message_read" ADD CONSTRAINT "fk_fw_chat_message_read_user" FOREIGN KEY ("user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_chat_participant
-- ----------------------------
ALTER TABLE "fw26v2"."fw_chat_participant" ADD CONSTRAINT "fk_fw_chat_participant_conversation" FOREIGN KEY ("conversation_id") REFERENCES "fw26v2"."fw_chat_conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_chat_participant" ADD CONSTRAINT "fk_fw_chat_participant_user" FOREIGN KEY ("user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_group_has_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_actions" ADD CONSTRAINT "fw_group_has_actions_group_id_foreign" FOREIGN KEY ("group_id") REFERENCES "fw26v2"."fw_groups" ("group_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_group_has_actions" ADD CONSTRAINT "fw_group_has_actions_module_id_action_id_foreign" FOREIGN KEY ("module_id", "action_id") REFERENCES "fw26v2"."fw_actions" ("module_id", "action_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_group_has_modules
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_modules" ADD CONSTRAINT "fw_group_has_modules_group_id_foreign" FOREIGN KEY ("group_id") REFERENCES "fw26v2"."fw_groups" ("group_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_group_has_modules" ADD CONSTRAINT "fw_group_has_modules_module_id_foreign" FOREIGN KEY ("module_id") REFERENCES "fw26v2"."fw_modules" ("module_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_group_has_users
-- ----------------------------
ALTER TABLE "fw26v2"."fw_group_has_users" ADD CONSTRAINT "fw_group_has_users_group_id_foreign" FOREIGN KEY ("group_id") REFERENCES "fw26v2"."fw_groups" ("group_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_inbox_message
-- ----------------------------
ALTER TABLE "fw26v2"."fw_inbox_message" ADD CONSTRAINT "fk_fw_inbox_message_recipient" FOREIGN KEY ("recipient_user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_inbox_message" ADD CONSTRAINT "fk_fw_inbox_message_sender" FOREIGN KEY ("sender_user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_inbox_message_attachment
-- ----------------------------
ALTER TABLE "fw26v2"."fw_inbox_message_attachment" ADD CONSTRAINT "fk_fw_inbox_message_attachment_created_by" FOREIGN KEY ("created_by") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fw26v2"."fw_inbox_message_attachment" ADD CONSTRAINT "fk_fw_inbox_message_attachment_message" FOREIGN KEY ("message_id") REFERENCES "fw26v2"."fw_inbox_message" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_log_activity
-- ----------------------------
ALTER TABLE "fw26v2"."fw_log_activity" ADD CONSTRAINT "fw_log_activity_session_id_foreign" FOREIGN KEY ("session_id") REFERENCES "fw26v2"."fw_sessions" ("session_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_notifikasi
-- ----------------------------
ALTER TABLE "fw26v2"."fw_notifikasi" ADD CONSTRAINT "fk_fw_notifikasi_user" FOREIGN KEY ("user_id") REFERENCES "fw26v2"."fw_users" ("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_user_has_actions
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_has_actions" ADD CONSTRAINT "fw_user_has_actions_module_id_action_id_foreign" FOREIGN KEY ("module_id", "action_id") REFERENCES "fw26v2"."fw_actions" ("module_id", "action_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ----------------------------
-- Foreign Keys structure for table fw_user_has_modules
-- ----------------------------
ALTER TABLE "fw26v2"."fw_user_has_modules" ADD CONSTRAINT "fw_user_has_modules_module_id_foreign" FOREIGN KEY ("module_id") REFERENCES "fw26v2"."fw_modules" ("module_id") ON DELETE CASCADE ON UPDATE CASCADE;
