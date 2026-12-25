# cost-predict

Predict the monthly AWS cost impact of a Terraform plan **before** merging a pull request.

## Quick start (Node 22+, zero dependencies)

```bash
# Run unit tests
npm test

# Estimate cost of a Terraform plan JSON (terminal table)
node src/cli.ts fixtures/sample-plan-create.json

# Fail CI (exit code 2) if monthly increase exceeds $150
node src/cli.ts fixtures/sample-plan-create.json --budget 150

# Show costs in Indian Rupees (INR)
node src/cli.ts fixtures/sample-plan-optimize.json --currency INR

# Output a GitHub PR Markdown comment
node src/cli.ts fixtures/sample-plan-create.json --format markdown

# Estimate or diff Kubernetes Deployment/StatefulSet YAML (EKS Fargate pricing)
node src/cli.ts fixtures/k8s-deployment.yaml
node src/cli.ts fixtures/k8s-deployment.yaml fixtures/k8s-scaled.yaml --budget 150
```

## Run with real Terraform

```bash
terraform plan -out=tfplan
terraform show -json tfplan > plan.json
node src/cli.ts plan.json --budget 100
```

## Run in Docker

```bash
docker build -t cost-predict .
docker run --rm cost-predict
docker run --rm -v "$PWD/fixtures:/data:ro" cost-predict /data/sample-plan-optimize.json --currency INR
```

## Supported AWS Resources
- `aws_instance` (EC2 compute + root EBS volume)
- `aws_db_instance` (RDS single/Multi-AZ compute + storage)
- `aws_nat_gateway` (hourly + estimated data processing)
- `aws_lb` / `aws_alb` (Application / Network Load Balancer)
- `aws_ebs_volume`, `aws_s3_bucket`, `aws_lambda_function`
