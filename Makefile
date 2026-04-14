IMAGE  ?= kickstart
PORT   ?= 4280
ENV    ?= .env

-include $(ENV)
BUILD_ARGS = $(foreach v, $(filter VITE_%, $(.VARIABLES)), --build-arg $(v)=$($(v)))

.PHONY: build run dev stop clean

build:
	docker build $(BUILD_ARGS) -t $(IMAGE) .

run:
	docker run --rm -p $(PORT):4280 --env-file $(ENV) --name $(IMAGE) $(IMAGE)

dev: build run

stop:
	-docker stop $(IMAGE) 2>/dev/null

clean: stop
	-docker rmi $(IMAGE) 2>/dev/null
