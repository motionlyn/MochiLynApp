cmake_minimum_required(VERSION 3.18.1)
project(mochiengine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_FLAGS "${CMAKE_CXX_FLAGS} -O3 -fvisibility=hidden -fno-exceptions -fno-rtti -Wall")

add_library(mochiengine SHARED chess.cpp engine_jni.cpp)
target_link_libraries(mochiengine log)
