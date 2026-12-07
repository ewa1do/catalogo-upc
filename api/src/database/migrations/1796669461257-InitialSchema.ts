import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1796669461257 implements MigrationInterface {
  name = 'InitialSchema1796669461257';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "categories" ("code" character varying(10) NOT NULL, "name" character varying(100), CONSTRAINT "PK_77d7eff8a7aaa05457a12b8007a" PRIMARY KEY ("code"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "subcategories" ("code" character varying(20) NOT NULL, "category_code" character varying(10) NOT NULL, "name" character varying(100), CONSTRAINT "PK_83d2c895ee7bbb623cc71aabe53" PRIMARY KEY ("code"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "csv_import_rows" ("id" SERIAL NOT NULL, "file_sha256" character(64) NOT NULL, "line_number" integer NOT NULL, "source_id" text, "upc_description" text, "upc_code" text, "category_code" text, "subcategory_code" text, "date_added" text, "updated_date" text, "added_by" text, "modified_by" text, "raw_line" text NOT NULL, "status" character varying(32) NOT NULL, "reasons" text array NOT NULL DEFAULT '{}', "imported_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_csv_import_rows_file_line" UNIQUE ("file_sha256", "line_number"), CONSTRAINT "CHK_csv_import_rows_status" CHECK ("status" IN ('loaded', 'loaded_with_warnings', 'skipped', 'rejected')), CONSTRAINT "PK_1b8a81f869dddcee7e9abe04506" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "products" ("id" SERIAL NOT NULL, "upc_code" character(12) NOT NULL, "upc_description" text, "subcategory_code" character varying(20) NOT NULL, "date_added" TIMESTAMP WITH TIME ZONE NOT NULL, "updated_date" TIMESTAMP WITH TIME ZONE, "added_by" character varying(100) NOT NULL, "modified_by" character varying(100), CONSTRAINT "UQ_products_upc_code" UNIQUE ("upc_code"), CONSTRAINT "CHK_products_upc_code" CHECK ("upc_code" ~ '^[0-9]{12}$'), CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."user_role" AS ENUM('admin', 'manager')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" SERIAL NOT NULL, "email" character varying(255) NOT NULL, "password_hash" character varying(255) NOT NULL, "role" "public"."user_role" NOT NULL, CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "subcategories" ADD CONSTRAINT "FK_540e832ce59fa4d5b2b7ad62072" FOREIGN KEY ("category_code") REFERENCES "categories"("code") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "FK_3e72708a1e16fc862b8ea405f97" FOREIGN KEY ("subcategory_code") REFERENCES "subcategories"("code") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "products" DROP CONSTRAINT "FK_3e72708a1e16fc862b8ea405f97"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subcategories" DROP CONSTRAINT "FK_540e832ce59fa4d5b2b7ad62072"`,
    );
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."user_role"`);
    await queryRunner.query(`DROP TABLE "products"`);
    await queryRunner.query(`DROP TABLE "csv_import_rows"`);
    await queryRunner.query(`DROP TABLE "subcategories"`);
    await queryRunner.query(`DROP TABLE "categories"`);
  }
}
