ALTER TABLE password_reset_tokens
  DROP CONSTRAINT IF EXISTS "password_reset_tokens_UsuarioId_fkey";

ALTER TABLE password_reset_tokens
  ADD CONSTRAINT "password_reset_tokens_UsuarioId_fkey"
  FOREIGN KEY ("UsuarioId")
  REFERENCES usuario ("Id")
  ON UPDATE CASCADE
  ON DELETE CASCADE;
