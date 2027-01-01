\getenv stage_password STAGE_DB_PASSWORD
\getenv prod_password PROD_DB_PASSWORD

CREATE ROLE fin_stage LOGIN PASSWORD :'stage_password';
CREATE ROLE fin_prod LOGIN PASSWORD :'prod_password';

CREATE DATABASE fin_stage OWNER fin_stage;
CREATE DATABASE fin_prod OWNER fin_prod;

REVOKE ALL ON DATABASE fin_stage FROM PUBLIC;
REVOKE ALL ON DATABASE fin_prod FROM PUBLIC;
