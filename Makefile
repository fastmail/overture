node_modules: package-lock.json
	npm ci $(NPM_INSTALL_FLAGS)

clobber:
	rm -rf node_modules
