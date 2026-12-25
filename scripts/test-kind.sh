#!/usr/bin/env bash
set -euo pipefail

CLUSTER="cost-predict-lab"

echo "1) Checking Docker..."
docker info >/dev/null 2>&1 || { echo "Please open Docker Desktop first, then re-run this script."; exit 1; }

echo "2) Creating local Kubernetes cluster ($CLUSTER) with kind..."
kind get clusters | grep -qx "$CLUSTER" || kind create cluster --name "$CLUSTER"

echo "3) Creating prod namespace and applying k8s-deployment.yaml..."
kubectl create namespace prod --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f fixtures/k8s-deployment.yaml

echo "4) Checking workloads in cluster..."
kubectl get deployments,statefulsets -n prod

echo "5) Running cost-predict scaling diff before applying k8s-scaled.yaml..."
node src/cli.ts fixtures/k8s-deployment.yaml fixtures/k8s-scaled.yaml --currency INR

echo "Done! To delete the lab cluster later, run: kind delete cluster --name $CLUSTER"
