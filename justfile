# List the commands
default:
    @just --list

# Prepare a fresh clone
setup:
    scripts/setup.sh

# Start the server
dev $GEONOSIS_LISTEN="127.0.0.1:4000":
    cargo run --package server

# Run every check
check:
    scripts/check.sh
