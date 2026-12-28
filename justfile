# List the commands
default:
    @just --list

# Prepare a fresh clone
setup:
    scripts/setup.sh

# Start the server on an empty database that ends with it
dev $GEONOSIS_LISTEN="127.0.0.1:4000" $GEONOSIS_PODS_LISTEN="127.0.0.1:4001" $GEONOSIS_PERSON="dev":
    scripts/with-postgres.sh cargo run --package server -- serve

# Start the page at /issues/<number>. It asks the server of `just dev`
web:
    pnpm --filter @geonosis/web run dev

# Write the generated files
generate:
    scripts/with-postgres.sh scripts/generate.sh

# Run every check
check:
    scripts/check.sh
