@Library('gamatecha-internal-shared-library') _

gamatechaPipeline(
    serviceName: 'frontend-boilerplate-tsr',
    servicePort: '80',

    imageTagPattern: 'build_number',
    
    stackNameOverride: [
        production: 'production_frontend-boilerplate-tsr',
        staging: 'staging_frontend-boilerplate-tsr',
        development: 'development_frontend-boilerplate-tsr'
    ],
    
    domainMap: [
        production: 'frontend-boilerplate-tsr.gamatecha.space',
        staging: 'stg-frontend-boilerplate-tsr.gamatecha.space',
        development: 'dev-frontend-boilerplate-tsr.gamatecha.space'
    ],

    enableTest: true,
    testCommand: 'pnpm test:coverage'
)
